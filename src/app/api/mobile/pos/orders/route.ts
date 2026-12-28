import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { filterMobileOrdersBySearch } from "@/lib/mobile-orders-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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
  takeawayServiceAmount: z.number().int().min(0).max(10_000_000).optional(),
  paymentMethod: z.enum(["cash", "qris", "split"]).default("cash"),
  amountReceived: z.number().int().min(0).default(0),
  splitCashAmount: z.number().int().min(0).optional(),
  splitQrisAmount: z.number().int().min(0).optional(),
  idempotencyKey: z.string().trim().min(6).max(100),
  isEntertain: z.boolean().optional(),
  entertainReason: z.string().trim().max(240).optional(),
});

async function readOutletShiftOpenSafe(outletId: string): Promise<boolean> {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("outlets")
      .select("is_shift_open")
      .eq("id", outletId)
      .maybeSingle();

    if (error || !data) {
      return true;
    }
    return data.is_shift_open !== false;
  } catch {
    return true;
  }
}

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async (staff) => {
      const sp = request.nextUrl.searchParams;
      const search = sp.get("search");
      const [data, isShiftOpen] = await Promise.all([
        getCashierWorkspaceData({
          historyStartDate: sp.get("startDate"),
          historyEndDate: sp.get("endDate"),
        }),
        readOutletShiftOpenSafe(staff.outletId),
      ]);

      const filteredRecent = filterMobileOrdersBySearch(
        data.recentOrders,
        search
      );

      return NextResponse.json({
        ok: true,
        outlet: {
          ...data.outlet,
          isShiftOpen,
        },
        isShiftOpen,
        printerStationsCount: data.printerStations.length,
        pendingOrders: data.pendingOrders,
        recentOrders: filteredRecent,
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
        takeawayServiceAmount: payload.takeawayServiceAmount,
        paymentMethod: payload.paymentMethod,
        amountReceived: payload.amountReceived,
        splitCashAmount: payload.splitCashAmount,
        splitQrisAmount: payload.splitQrisAmount,
        idempotencyKey: payload.idempotencyKey,
        isEntertain: payload.isEntertain,
        entertainReason: payload.entertainReason,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
