import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getOrderReceiptDetail } from "@/server/cashier";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async () => {
      const { orderId } = await context.params;
      if (!z.string().uuid().safeParse(orderId).success) {
        return NextResponse.json(
          { ok: false, message: "ID order tidak valid." },
          { status: 400 }
        );
      }

      const receiptDetail = await getOrderReceiptDetail(orderId);
      if (!receiptDetail) {
        return NextResponse.json(
          { ok: false, message: "Struk order tidak ditemukan." },
          { status: 404 }
        );
      }

      return NextResponse.json({
        ok: true,
        receiptDetail,
      });
    }
  );
}
