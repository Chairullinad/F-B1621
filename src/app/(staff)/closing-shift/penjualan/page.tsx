import { ClosingShiftWorkspace } from "@/components/closing-shift/closing-shift-workspace";
import { getShiftClosingWorkspaceData } from "@/server/cashier-shift";

export const dynamic = "force-dynamic";

export default async function ClosingShiftPenjualanPage() {
  const data = await getShiftClosingWorkspaceData({ defaultSalesToMonth: true });
  return <ClosingShiftWorkspace initialData={data} activeView="penjualan" />;
}
