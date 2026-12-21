import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  getWastePageDataForStaff,
  recordWasteForStaff,
} from "@/server/inventory";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const createWasteSchema = z.object({
  ingredientId: z.string().uuid("ID bahan baku tidak valid."),
  qty: z.number().positive("Kuantitas waste harus > 0."),
  reason: z.enum(["Busuk", "Expired", "Tumpah", "Rusak Produksi", "Lainnya"]),
  notes: z.string().trim().max(200).optional(),
});

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse"],
      requiredPermission: "opname_waste",
    },
    async (staff) => {
      const data = await getWastePageDataForStaff(staff);
      return NextResponse.json({
        ok: true,
        ingredients: data.ingredients,
        wasteLogs: data.wasteLogs,
      });
    }
  );
}

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse"],
      requiredPermission: "opname_waste",
    },
    async (staff) => {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const parsed = createWasteSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Input waste tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await recordWasteForStaff(staff, parsed.data);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
