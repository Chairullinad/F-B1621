import { PrinterSettingsManager } from "@/components/dashboard/printer-settings-manager";
import { getPrinterSettingsPageData } from "@/server/printers";

export const dynamic = "force-dynamic";

export default async function PengaturanPrinterPage({
  searchParams,
}: {
  searchParams: Promise<{ outletId?: string }>;
}) {
  const sp = await searchParams;
  const initialData = await getPrinterSettingsPageData({
    outletId: sp.outletId,
  });

  return <PrinterSettingsManager initialData={initialData} />;
}
