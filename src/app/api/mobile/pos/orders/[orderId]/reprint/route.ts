import { NextResponse, type NextRequest } from "next/server";
import { mobileOrderIdSchema } from "@/lib/mobile-orders-api";
import {
  getOrderReceiptDetail,
  recordReceiptReprintAction,
} from "@/server/cashier";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

export async function POST(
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
      if (!mobileOrderIdSchema.safeParse(orderId).success) {
        return NextResponse.json(
          { ok: false, message: "ID order tidak valid." },
          { status: 400 }
        );
      }

      const [reprintRes, receiptDetail] = await Promise.all([
        recordReceiptReprintAction({ orderId }),
        getOrderReceiptDetail(orderId),
      ]);

      if (!reprintRes.ok || !receiptDetail) {
        return NextResponse.json(
          {
            ok: false,
            message: reprintRes.ok
              ? "Struk order tidak ditemukan."
              : reprintRes.message,
          },
          { status: 404 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: reprintRes.message,
        receiptDetail,
      });
    }
  );
}
