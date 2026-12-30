import { NextResponse, type NextRequest } from "next/server";
import { getWibPeriodBounds, parseWibDateRange } from "@/lib/datetime";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { OrderStatus } from "@/lib/types/database";
import {
  buildMobileModulePermissions,
  loadActiveMobileOutlets,
  withMobileApiStaff,
} from "@/server/mobile-api-auth";
import { fetchAllPaginated, fetchInChunksPaginated } from "@/server/query-helpers";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(request, undefined, async (staff) => {
    const admin = createSupabaseAdminClient();
    const sp = request.nextUrl.searchParams;
    const customRange = parseWibDateRange(sp.get("startDate"), sp.get("endDate"));
    const bounds = customRange
      ? {
          startIso: customRange.startIso,
          endIso: customRange.endIso,
          label: customRange.label,
          startDateWib: customRange.startDateWib,
          endDateWib: customRange.endDateWib,
        }
      : getWibPeriodBounds("today");

    const permissions = buildMobileModulePermissions(staff);
    const outlets = await loadActiveMobileOutlets(staff);
    const activeOutlet =
      outlets.find((o) => o.id === staff.outletId) ?? outlets[0];
    const activeOutletId = activeOutlet?.id ?? staff.outletId;
    const activeOutletName = activeOutlet?.name ?? "1621 GROUP";
    const activeOutletLogoUrl = activeOutlet?.logoUrl ?? null;

    const [ordersRes, draftRes, pendingOrdersRes] = await Promise.all([
      permissions.canDashboardSummary
        ? fetchAllPaginated<{
            id: string;
            status: OrderStatus;
            total: number;
            is_entertain?: boolean;
          }>((from, to) =>
            admin
              .from("orders")
              .select("id, status, total, is_entertain")
              .eq("outlet_id", activeOutletId)
              .is("deleted_at", null)
              .gte("created_at", bounds.startIso ?? new Date().toISOString())
              .lte("created_at", bounds.endIso ?? new Date().toISOString())
              .range(from, to)
          )
        : Promise.resolve([]),
      admin
        .from("cashier_shift_drafts")
        .select(
          "opening_cash, shift_start_iso, shift_in_cashier_name, shift_out_cashier_name, updated_at"
        )
        .eq("outlet_id", activeOutletId)
        .maybeSingle(),
      admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("outlet_id", activeOutletId)
        .eq("status", "pending")
        .is("deleted_at", null),
    ]);

    const paidOrders = ordersRes.filter(
      (ord) =>
        (ord.status === "paid" ||
          ord.status === "ready" ||
          ord.status === "served") &&
        !Boolean(ord.is_entertain)
    );
    const paidOrderIds = paidOrders.map((o) => String(o.id));

    const [refundRows, orderItemRows] =
      permissions.canDashboardSummary && paidOrderIds.length > 0
        ? await Promise.all([
            fetchInChunksPaginated<{ order_id: string; amount: number }>({
              ids: paidOrderIds,
              fetchChunk: (chunk, from, to) =>
                admin
                  .from("refunds")
                  .select("order_id, amount")
                  .in("order_id", chunk)
                  .range(from, to),
            }),
            fetchInChunksPaginated<{ qty: number }>({
              ids: paidOrderIds,
              fetchChunk: (chunk, from, to) =>
                admin
                  .from("order_items")
                  .select("qty")
                  .in("order_id", chunk)
                  .range(from, to),
            }),
          ])
        : [[], []];

    const grossSales = paidOrders.reduce(
      (sum, o) => sum + Number(o.total ?? 0),
      0
    );
    const totalRefund = refundRows.reduce(
      (sum, r) => sum + Number(r.amount ?? 0),
      0
    );
    const totalSales = Math.max(0, grossSales - totalRefund);
    const totalTransactions = paidOrders.length;
    const totalProductsSold = orderItemRows.reduce(
      (sum, item) => sum + Number(item.qty ?? 0),
      0
    );

    const draftRow = draftRes.data as Record<string, unknown> | null;

    return NextResponse.json({
      ok: true,
      activeOutletId,
      activeOutletName,
      activeOutletLogoUrl,
      outlets,
      filter: {
        startDate: bounds.startDateWib,
        endDate: bounds.endDateWib,
        periodLabel: bounds.label,
      },
      summary: {
        totalSales,
        totalTransactions,
        totalProductsSold,
        pendingOrdersCount: pendingOrdersRes.count ?? 0,
      },
      activeShift: draftRow
        ? {
            hasDraft: true,
            openingCash: Number(draftRow.opening_cash ?? 0),
            shiftStartIso: String(draftRow.shift_start_iso ?? ""),
            shiftInCashierName: String(
              draftRow.shift_in_cashier_name ?? staff.fullName
            ),
            shiftOutCashierName: String(
              draftRow.shift_out_cashier_name ?? staff.fullName
            ),
          }
        : {
            hasDraft: false,
            openingCash: 0,
            shiftStartIso: null,
            shiftInCashierName: staff.fullName,
            shiftOutCashierName: staff.fullName,
          },
      permissions,
    });
  });
}
