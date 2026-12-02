import { ClosingShiftWorkspace } from "@/components/closing-shift/closing-shift-workspace";
import { getShiftClosingWorkspaceData } from "@/server/cashier-shift";

export const dynamic = "force-dynamic";

export default async function ClosingShiftPemasukanPage() {
  const data = await getShiftClosingWorkspaceData();
  return <ClosingShiftWorkspace initialData={data} activeView="pemasukan" />;
}
