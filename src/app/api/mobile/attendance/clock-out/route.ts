import { NextResponse, type NextRequest } from "next/server";
import { performAttendanceClockOutForStaff } from "@/server/attendance";
import {
  extractRequestIpAndDevice,
  withMobileApiStaff,
} from "@/server/mobile-api-auth";

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier", "warehouse", "kitchen", "waiter"],
      requiredPermission: "absensi",
    },
    async (staff) => {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const meta = extractRequestIpAndDevice(request);
      const res = await performAttendanceClockOutForStaff(
        staff,
        {
          ...body,
          sourceChannel: "mobile",
        },
        meta
      );

      if (!res.ok) {
        return NextResponse.json(
          {
            ok: false,
            message: res.message,
            isSecurityBlocked: Boolean(res.isSecurityBlocked),
          },
          { status: res.statusCode ?? 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: res.message,
        record: res.record ?? null,
      });
    }
  );
}
