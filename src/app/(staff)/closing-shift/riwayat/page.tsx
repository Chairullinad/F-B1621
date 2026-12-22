import { ClosingShiftWorkspace } from "@/components/closing-shift/closing-shift-workspace";
import { getShiftClosingWorkspaceData } from "@/server/cashier-shift";

export const dynamic = "force-dynamic";

export default async function ClosingShiftRiwayatPage({
  searchParams,
}: {
  searchParams: Promise<{
    historyStartDate?: string;
    historyEndDate?: string;
  }>;
}) {
  const params = await searchParams;
  const data = await getShiftClosingWorkspaceData({
    historyStartDate: params.historyStartDate ?? null,
    historyEndDate: params.historyEndDate ?? null,
  });
  return <ClosingShiftWorkspace initialData={data} activeView="riwayat" />;
}
