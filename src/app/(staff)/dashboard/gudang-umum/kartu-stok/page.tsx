import { CentralSchemaAlert } from "@/components/inventory/central-schema-alert";
import { StockCardViewer } from "@/components/inventory/stock-card-viewer";
import { getCentralStockCardData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumKartuStokPage() {
  const data = await getCentralStockCardData();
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
    />
  );
}
