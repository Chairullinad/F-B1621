import { AttendanceWorkspace } from "@/components/attendance/attendance-workspace";
import { getAttendancePageDataAction } from "@/server/attendance";

export const dynamic = "force-dynamic";

interface AbsensiPageProps {
  searchParams: Promise<{
    tab?: string;
    startDate?: string;
    endDate?: string;
    outletId?: string;
  }>;
}

export default async function AbsensiPage({ searchParams }: AbsensiPageProps) {
  const sp = await searchParams;
  const data = await getAttendancePageDataAction({
    startDateYmd: sp.startDate,
    endDateYmd: sp.endDate,
    filterOutletId: sp.outletId ?? null,
  });

  const initialTab =
    sp.tab === "lokasi"
      ? "lokasi"
      : sp.tab === "rekap"
        ? "rekap"
        : "presensi";

  return <AttendanceWorkspace initialData={data} initialTab={initialTab} />;
}
