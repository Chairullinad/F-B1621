import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  getAttendanceWorkspaceDataForStaff,
  saveAttendanceLocationForStaff,
  softDeleteAttendanceLocationForStaff,
  toggleAttendanceLocationActiveForStaff,
} from "@/server/attendance";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const toggleLocationSchema = z.object({
  id: z.string().uuid("ID lokasi tidak valid."),
  isActive: z.boolean(),
});

const deleteLocationSchema = z.object({
  id: z.string().uuid("ID lokasi tidak valid."),
});

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier", "warehouse", "kitchen", "waiter"],
      requiredPermission: "absensi",
    },
    async (staff) => {
      const data = await getAttendanceWorkspaceDataForStaff(staff);
      return NextResponse.json({
        ok: true,
        schemaMissing: data.schemaMissing,
        schemaMessage: data.schemaMessage,
        canManageLocations: data.canManageLocations,
        activeLocations: data.activeLocations,
        allLocations: data.allLocations,
        outlets: data.outlets,
      });
    }
  );
}

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner"],
      requiredPermission: "absensi_lokasi",
    },
    async (staff) => {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const res = await saveAttendanceLocationForStaff(staff, body);
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, message: res.message },
          { status: res.statusCode ?? 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: res.message,
        location: res.location ?? null,
      });
    }
  );
}

export async function PATCH(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner"],
      requiredPermission: "absensi_lokasi",
    },
    async (staff) => {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const toggleParsed = toggleLocationSchema.safeParse(body);
      if (toggleParsed.success && Object.keys(body as Record<string, unknown>).length <= 2) {
        const res = await toggleAttendanceLocationActiveForStaff(
          staff,
          toggleParsed.data.id,
          toggleParsed.data.isActive
        );
        if (!res.ok) {
          return NextResponse.json(
            { ok: false, message: res.message },
            { status: res.statusCode ?? 400 }
          );
        }
        return NextResponse.json({
          ok: true,
          message: res.message,
          location: res.location ?? null,
        });
      }

      const res = await saveAttendanceLocationForStaff(staff, body);
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, message: res.message },
          { status: res.statusCode ?? 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        message: res.message,
        location: res.location ?? null,
      });
    }
  );
}

export async function DELETE(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner"],
      requiredPermission: "absensi_lokasi",
    },
    async (staff) => {
      const idFromQuery = request.nextUrl.searchParams.get("id");
      let idCandidate = idFromQuery;
      if (!idCandidate) {
        try {
          const body = (await request.json()) as { id?: string };
          idCandidate = body.id ?? null;
        } catch {
          idCandidate = null;
        }
      }

      const parsed = deleteLocationSchema.safeParse({ id: idCandidate });
      if (!parsed.success) {
        return NextResponse.json(
          { ok: false, message: parsed.error.issues[0]?.message ?? "ID lokasi tidak valid." },
          { status: 400 }
        );
      }

      const res = await softDeleteAttendanceLocationForStaff(staff, parsed.data.id);
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, message: res.message },
          { status: res.statusCode ?? 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: res.message,
      });
    }
  );
}
