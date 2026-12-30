import { NextResponse, type NextRequest } from "next/server";
import { getAttendanceWorkspaceDataForStaff } from "@/server/attendance";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier", "warehouse", "kitchen", "waiter"],
      requiredPermission: "absensi",
    },
    async (staff) => {
      const startDateYmd = request.nextUrl.searchParams.get("startDate") ?? undefined;
      const endDateYmd = request.nextUrl.searchParams.get("endDate") ?? undefined;
      const filterOutletId = request.nextUrl.searchParams.get("outletId");

      const data = await getAttendanceWorkspaceDataForStaff(staff, {
        startDateYmd,
        endDateYmd,
        filterOutletId,
      });

      return NextResponse.json({
        ok: true,
        ...data,
      });
    }
  );
}
