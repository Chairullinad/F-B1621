import { NextResponse, type NextRequest } from "next/server";
import { reviseMobileOrderSchema } from "@/lib/mobile-orders-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  applyOrderDiscountAction,
  revisePendingOrderItemsAction,
} from "@/server/cashier";
import { withMobileApiStaff } from "@/server/mobile-api-auth";
import { parseMobileOrderRouteInput } from "@/server/mobile-orders-helpers";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async (staff) => {
      const { orderId } = await context.params;
      const parsed = await parseMobileOrderRouteInput(
        request,
        orderId,
        reviseMobileOrderSchema
      );
      if (!parsed.ok) return parsed.response;

      let nextVersion = parsed.data.expectedVersion;
      const messages: string[] = [];

      if (parsed.data.items) {
        const revRes = await revisePendingOrderItemsAction({
          orderId: parsed.orderId,
          expectedVersion: nextVersion,
          reason: parsed.data.reason ?? "Revisi item oleh kasir mobile",
          items: parsed.data.items,
        });
        if (!revRes.ok) {
          return NextResponse.json(revRes, { status: 400 });
        }
        messages.push(revRes.message);

        if (parsed.data.discountType) {
          const admin = createSupabaseAdminClient();
          const { data: refreshed } = await admin
            .from("orders")
            .select("version")
            .eq("id", parsed.orderId)
            .eq("outlet_id", staff.outletId)
            .maybeSingle();
          if (refreshed?.version !== undefined && refreshed.version !== null) {
            nextVersion = Number(refreshed.version);
          } else {
            nextVersion += 1;
          }
        }
      }

      if (parsed.data.discountType) {
        const discRes = await applyOrderDiscountAction({
          orderId: parsed.orderId,
          expectedVersion: nextVersion,
          discountType: parsed.data.discountType,
          discountValue: parsed.data.discountValue ?? 0,
          reason:
            parsed.data.discountReason?.trim() ||
            parsed.data.reason?.trim() ||
            "Penyesuaian diskon kasir",
        });
        if (!discRes.ok) {
          return NextResponse.json(discRes, { status: 400 });
        }
        messages.push(discRes.message);
      }

      return NextResponse.json({
        ok: true,
        message:
          messages.join(" • ") || "Perubahan pesanan berhasil disimpan.",
      });
    }
  );
}
