import { NextResponse, type NextRequest } from "next/server";
import { payMobileOrderSchema } from "@/lib/mobile-orders-api";
import {
  getOrderReceiptDetail,
  processOrderPaymentAction,
} from "@/server/cashier";
import { withMobileApiStaff } from "@/server/mobile-api-auth";
import { parseMobileOrderRouteInput } from "@/server/mobile-orders-helpers";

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
      const parsed = await parseMobileOrderRouteInput(
        request,
        orderId,
        payMobileOrderSchema
      );
      if (!parsed.ok) return parsed.response;

      const payRes = await processOrderPaymentAction({
        orderId: parsed.orderId,
        expectedVersion: parsed.data.expectedVersion,
        method: parsed.data.method,
        amountReceived: parsed.data.amountReceived,
        splitCashAmount: parsed.data.splitCashAmount,
        splitCashReceived: parsed.data.splitCashReceived,
        splitQrisAmount: parsed.data.splitQrisAmount,
      });

      if (!payRes.ok) {
        return NextResponse.json(payRes, { status: 400 });
      }

      const receiptDetail = await getOrderReceiptDetail(parsed.orderId);

      return NextResponse.json({
        ...payRes,
        receiptDetail,
      });
    }
  );
}
