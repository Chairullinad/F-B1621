import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  getOrderReceiptDetail,
  processOrderPaymentAction,
} from "@/server/cashier";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const payOrderSchema = z.object({
  expectedVersion: z.number().int().min(1),
  method: z.enum(["qris", "cash"]),
  amountReceived: z.number().int("Nominal harus bilangan bulat Rupiah.").min(0),
});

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
      if (!z.string().uuid().safeParse(orderId).success) {
        return NextResponse.json(
          { ok: false, message: "ID order tidak valid." },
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

      const parsed = payOrderSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data pembayaran tidak valid.",
          },
          { status: 400 }
        );
      }

      const payRes = await processOrderPaymentAction({
        orderId,
        expectedVersion: parsed.data.expectedVersion,
        method: parsed.data.method,
        amountReceived: parsed.data.amountReceived,
      });

      if (!payRes.ok) {
        return NextResponse.json(payRes, { status: 400 });
      }

      const receiptDetail = await getOrderReceiptDetail(orderId);

      return NextResponse.json({
        ...payRes,
        receiptDetail,
      });
    }
  );
}
