import { NextResponse, type NextRequest } from "next/server";
import { hasUserPermission } from "@/lib/auth";
import { updatePrinterStationMobileSchema } from "@/lib/mobile-stock-api";
import { withMobileApiStaff } from "@/server/mobile-api-auth";
import {
  getPrinterSettingsPageData,
  updatePrinterStationAction,
} from "@/server/printers";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
    },
    async (staff) => {
      const canAccess =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "pengaturan") ||
        hasUserPermission(staff.role, staff.customPermissions, "kasir");

      if (!canAccess) {
        return NextResponse.json(
          { ok: false, message: "Anda tidak memiliki izin mengakses Pengaturan Printer." },
          { status: 403 }
        );
      }

      const data = await getPrinterSettingsPageData({
        outletId: staff.outletId,
      });

      return NextResponse.json({
        ok: true,
        canManageStations: data.staff.canManageStations,
        migrationMissing: data.migrationMissing,
        stations: data.stations,
      });
    }
  );
}

export async function PATCH(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
    },
    async (staff) => {
      const canManage =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "pengaturan") ||
        hasUserPermission(staff.role, staff.customPermissions, "kasir");

      if (!canManage) {
        return NextResponse.json(
          { ok: false, message: "Anda tidak memiliki izin mengubah station printer." },
          { status: 403 }
        );
      }

      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const parsed = updatePrinterStationMobileSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data pembaruan station printer tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await updatePrinterStationAction({
        id: parsed.data.id,
        outletId: staff.outletId,
        stationName: parsed.data.stationName,
        stationRole: parsed.data.stationRole,
        paperSize: parsed.data.paperSize,
        printTemplate: parsed.data.printTemplate,
        btDeviceId: parsed.data.btDeviceId ?? null,
        btDeviceName: parsed.data.btDeviceName ?? null,
        isActive: parsed.data.isActive,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
