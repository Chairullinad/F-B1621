import { NextResponse, type NextRequest } from "next/server";
import { voidMobileOrderSchema } from "@/lib/mobile-orders-api";
import {
  cancelOrderWithRefundAction,
  voidPaidOrderItemsAction,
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
        voidMobileOrderSchema
      );
      if (!parsed.ok) return parsed.response;

      if (parsed.data.mode === "partial_items") {
        const res = await voidPaidOrderItemsAction({
          orderId: parsed.orderId,
          expectedVersion: parsed.data.expectedVersion,
          reasonCategory: parsed.data.reasonCategory ?? "other",
          reason: parsed.data.reason,
          itemsToVoid: parsed.data.itemsToVoid,
          outOfStockProductIds: parsed.data.outOfStockProductIds,
        });
        return NextResponse.json(res, { status: res.ok ? 200 : 400 });
      }

      const res = await cancelOrderWithRefundAction({
        orderId: parsed.orderId,
        expectedVersion: parsed.data.expectedVersion,
        reasonCategory: parsed.data.reasonCategory ?? "other",
        reason: parsed.data.reason,
        outOfStockProductIds: parsed.data.outOfStockProductIds,
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
