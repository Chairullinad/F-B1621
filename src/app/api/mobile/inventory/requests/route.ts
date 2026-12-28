import { NextResponse, type NextRequest } from "next/server";
import { hasUserPermission } from "@/lib/auth";
import { quickStockRequestMobileSchema } from "@/lib/mobile-stock-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { withMobileApiStaff } from "@/server/mobile-api-auth";
import {
  getWarehouseDistributionData,
  requestOutletIngredientToCentralAction,
} from "@/server/warehouse-distribution";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier"],
    },
    async (staff) => {
      const canCreateRequests =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "inventory_request");

      if (!canCreateRequests) {
        const admin = createSupabaseAdminClient();
        const { data: ingRows } = await admin
          .from("ingredients")
          .select("id, name, category, unit, current_stock, min_stock")
          .eq("outlet_id", staff.outletId)
          .eq("is_active", true)
          .is("deleted_at", null)
          .order("name", { ascending: true });

        const ingredients = (ingRows ?? []).map((i) => ({
          id: String(i.id),
          name: String(i.name ?? ""),
          category: String(i.category ?? ""),
          unit: String(i.unit ?? "pcs"),
          currentStock: Number(i.current_stock ?? 0),
          minStock: Number(i.min_stock ?? 0),
        }));

        return NextResponse.json({
          ok: true,
          canCreateRequests: false,
          message:
            "Akun Anda belum memiliki izin Request Barang ke Gudang Umum. Hubungi Owner bila diperlukan.",
          ingredients,
          requests: [],
        });
      }

      const data = await getWarehouseDistributionData({
        scope: "outlet",
        mode: "request",
      });

      const ingredients = data.outletIngredients.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        unit: i.unit,
        currentStock: i.current_stock,
        minStock: i.min_stock,
      }));

      const requests = data.requests.map((req) => ({
        id: req.id,
        requestNo: req.request_no,
        status: req.status,
        priority: req.priority,
        notes: req.notes,
        rejectionReason: req.rejection_reason,
        createdAt: req.created_at,
        items: req.items.map((item) => ({
          id: item.id,
          itemName: item.item_name_snapshot,
          unit: item.unit,
          qtyRequested: item.qty_requested,
          qtyApproved: item.qty_approved,
        })),
      }));

      return NextResponse.json({
        ok: true,
        canCreateRequests: true,
        schemaReady: data.schemaReady,
        message: data.schemaMessage ?? "",
        ingredients,
        requests,
      });
    }
  );
}

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier"],
      requiredPermission: "inventory_request",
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

      const parsed = quickStockRequestMobileSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data request barang tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await requestOutletIngredientToCentralAction({
        outletIngredientId: parsed.data.outletIngredientId,
        qtyRequested: parsed.data.qtyRequested,
        priority: parsed.data.priority,
        notes: parsed.data.notes,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
