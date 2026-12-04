import { ClosingShiftVoidsView } from "@/components/closing-shift/closing-shift-voids-view";
import { getClosingShiftVoidRecordsData } from "@/server/manual-order-and-transactions";

export const dynamic = "force-dynamic";

export default async function ClosingShiftPembatalanPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    startDate?: string;
    endDate?: string;
  }>;
}) {
  const sp = await searchParams;
  const period =
    sp.period === "today" ||
    sp.period === "7d" ||
    sp.period === "30d" ||
    sp.period === "all"
      ? sp.period
      : "month";

  const data = await getClosingShiftVoidRecordsData({
    period,
    startDate: sp.startDate,
    endDate: sp.endDate,
  });

  return <ClosingShiftVoidsView initialData={data} activePeriod={period} />;
}
