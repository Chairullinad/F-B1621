import { StockCardViewer } from "@/components/inventory/stock-card-viewer";
import { toWibDateString } from "@/lib/datetime";
import { getOutletStockCardData } from "@/server/inventory";

export const dynamic = "force-dynamic";

export default async function OutletKartuStokPage({
  searchParams,
}: {
  searchParams?: Promise<{ startDate?: string; endDate?: string; all?: string }>;
}) {
  const resolved = searchParams
    ? await searchParams
    : ({} as { startDate?: string; endDate?: string; all?: string });
  const todayWib = toWibDateString();
  const data = await getOutletStockCardData({
    startDate: resolved.startDate || todayWib,
    endDate: resolved.endDate || resolved.startDate || todayWib,
    showAllDates: resolved.all === "1",
  });

  return (
    <StockCardViewer
      title={`Kartu Stok Outlet — ${data.outletName}`}
      subtitle={`Riwayat lengkap keluar-masuk bahan baku (${data.filterLabel}) dengan nama user & datetime WIB`}
      scope="outlet"
      ingredients={data.ingredients}
      movements={data.movements}
      initialStartDate={data.activeStartDate}
      initialEndDate={data.activeEndDate}
    />
  );
}
