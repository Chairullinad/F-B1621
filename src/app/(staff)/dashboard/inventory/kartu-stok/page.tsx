import { StockCardViewer } from "@/components/inventory/stock-card-viewer";
import { getOutletStockCardData } from "@/server/inventory";

export const dynamic = "force-dynamic";

export default async function OutletKartuStokPage() {
  const data = await getOutletStockCardData();

  return (
    <StockCardViewer
      title={`Kartu Stok Outlet — ${data.outletName}`}
      subtitle={`Riwayat lengkap keluar-masuk bahan baku (${data.filterLabel}) dengan nama user & datetime WIB`}
      scope="outlet"
      ingredients={data.ingredients}
      movements={data.movements}
    />
  );
}
