import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { reviewStockOpnameForStaff } from "@/server/inventory";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const reviewSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ opnameId: string }> }
) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner"],
      requiredPermission: "opname_waste",
    },
    async (staff) => {
      const { opnameId } = await context.params;
      if (!z.string().uuid().safeParse(opnameId).success) {
        return NextResponse.json(
          { ok: false, message: "ID opname tidak valid." },
          { status: 400 }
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

      const parsed = reviewSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { ok: false, message: "Keputusan review tidak valid." },
          { status: 400 }
        );
      }

      const res = await reviewStockOpnameForStaff(staff, {
        opnameId,
        decision: parsed.data.decision,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
