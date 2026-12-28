import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { hasUserPermission } from "@/lib/auth";
import {
  getStockOpnamePageDataForStaff,
  submitBlindStockOpnameForStaff,
} from "@/server/inventory";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const submitMobileOpnameSchema = z.object({
  opnamePhase: z.enum(["opening", "closing", "general"]).default("opening"),
  counts: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        physicalQty: z.number().min(0, "Qty fisik tidak boleh negatif."),
        gudangQty: z.number().min(0).optional(),
        dapurQty: z.number().min(0).optional(),
        barQty: z.number().min(0).optional(),
      })
    )
    .min(1, "Minimal 1 bahan baku harus dihitung."),
  notes: z.string().trim().max(300).optional(),
  photoEvidenceNote: z.string().trim().max(200).optional(),
  digitalSignature: z.string().trim().min(2, "Tanda tangan digital wajib diisi."),
  autoApprove: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier"],
    },
    async (staff) => {
      const canOpname =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "inventory_opname") ||
        hasUserPermission(staff.role, staff.customPermissions, "opname_waste");
      if (!canOpname) {
        return NextResponse.json(
          { ok: false, message: "Anda tidak memiliki izin Stock Opname." },
          { status: 403 }
        );
      }

      const data = await getStockOpnamePageDataForStaff(staff);
      const phaseFilter = request.nextUrl.searchParams.get("phase");

      const filteredOpnames =
        phaseFilter === "opening" ||
        phaseFilter === "closing" ||
        phaseFilter === "general"
          ? data.opnames.filter((o) => (o.opname_phase ?? "general") === phaseFilter)
          : data.opnames;

      return NextResponse.json({
        ok: true,
        outletId: data.outletId,
        currentRole: data.currentRole,
        canAutoApprove: staff.role === "owner",
        unsyncedCount: data.unsyncedCount,
        ingredients: data.ingredients,
        opnames: filteredOpnames,
      });
    }
  );
}

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier"],
    },
    async (staff) => {
      const canOpname =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "inventory_opname") ||
        hasUserPermission(staff.role, staff.customPermissions, "opname_waste");
      if (!canOpname) {
        return NextResponse.json(
          { ok: false, message: "Anda tidak memiliki izin mengirim Stock Opname." },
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

      const parsed = submitMobileOpnameSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data opname tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await submitBlindStockOpnameForStaff(staff, parsed.data);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
