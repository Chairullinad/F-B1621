import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCashierWorkspaceData } from "@/server/cashier";
import {
  createManualCashierOrderAction,
  createOpenBillOrderAction,
} from "@/server/manual-order-and-transactions";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const createMobileOrderSchema = z.object({
  mode: z.enum(["paid", "open_bill"]).default("paid"),
  orderType: z.enum(["dine_in", "takeaway"]),
  customerName: z.string().trim().min(1, "Nama pelanggan wajib diisi.").max(80),
  tableId: z.string().uuid().nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("ID produk tidak valid."),
        qty: z.number().int().min(1).max(100),
        note: z.string().trim().max(160).nullable().optional(),
        addonOptionIds: z.array(z.string().uuid()).optional(),
      })
    )
    .min(1, "Pilih minimal 1 menu.")
    .max(40),
  discountType: z.enum(["none", "amount", "percent"]).optional(),
  discountValue: z.number().min(0).optional(),
  discountReason: z.string().trim().max(200).optional(),
  paymentMethod: z.enum(["cash", "qris"]).default("cash"),
  amountReceived: z.number().int().min(0).default(0),
  idempotencyKey: z.string().trim().min(6).max(100),
  isEntertain: z.boolean().optional(),
  entertainReason: z.string().trim().max(240).optional(),
});

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async () => {
      const sp = request.nextUrl.searchParams;
      const data = await getCashierWorkspaceData({
        historyStartDate: sp.get("startDate"),
        historyEndDate: sp.get("endDate"),
      });

      return NextResponse.json({
        ok: true,
        outlet: data.outlet,
        pendingOrders: data.pendingOrders,
        recentOrders: data.recentOrders,
        historyFilter: data.historyFilter,
      });
    }
  );
}

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "order_manual",
    },
    async () => {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const parsed = createMobileOrderSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data order POS tidak valid.",
          },
          { status: 400 }
        );
      }

      const payload = parsed.data;
      if (payload.mode === "open_bill") {
        const res = await createOpenBillOrderAction({
          orderType: payload.orderType,
          customerName: payload.customerName,
          tableId: payload.tableId ?? null,
          items: payload.items,
          discountType: payload.discountType,
          discountValue: payload.discountValue,
          discountReason: payload.discountReason,
          idempotencyKey: payload.idempotencyKey,
        });
        return NextResponse.json(res, { status: res.ok ? 200 : 400 });
      }

      const res = await createManualCashierOrderAction({
        orderType: payload.orderType,
        customerName: payload.customerName,
        tableId: payload.tableId ?? null,
        items: payload.items,
        discountType: payload.discountType,
        discountValue: payload.discountValue,
        discountReason: payload.discountReason,
        paymentMethod: payload.paymentMethod,
        amountReceived: payload.amountReceived,
        idempotencyKey: payload.idempotencyKey,
        isEntertain: payload.isEntertain,
        entertainReason: payload.entertainReason,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
