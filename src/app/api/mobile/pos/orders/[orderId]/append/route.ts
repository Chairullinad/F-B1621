import { NextResponse, type NextRequest } from "next/server";
import { appendMobileOpenBillSchema } from "@/lib/mobile-orders-api";
import { appendItemsToOpenBillAction } from "@/server/manual-order-and-transactions";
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
      requiredPermission: "order_manual",
    },
    async () => {
      const { orderId } = await context.params;
      const parsed = await parseMobileOrderRouteInput(
        request,
        orderId,
        appendMobileOpenBillSchema
      );
      if (!parsed.ok) return parsed.response;

      const res = await appendItemsToOpenBillAction({
        orderId: parsed.orderId,
        expectedVersion: parsed.data.expectedVersion,
        items: parsed.data.items,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
