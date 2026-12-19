import { NextResponse, type NextRequest } from "next/server";
import { getManualOrderWorkspaceData } from "@/server/manual-order-and-transactions";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "order_manual",
    },
    async () => {
      const openBillId = request.nextUrl.searchParams.get("openBillId") ?? undefined;
      const data = await getManualOrderWorkspaceData(openBillId);
      return NextResponse.json({
        ok: true,
        ...data,
      });
    }
  );
}
