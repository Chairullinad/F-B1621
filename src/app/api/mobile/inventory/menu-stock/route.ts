import { NextResponse, type NextRequest } from "next/server";
import { hasUserPermission } from "@/lib/auth";
import {
  evaluateMenuIngredientStatus,
  toggleMenuStockSchema,
  type RecipeIngredientSnapshot,
} from "@/lib/mobile-stock-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { toggleProductAvailabilityAction } from "@/server/master-data";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier", "kitchen", "waiter"],
    },
    async (staff) => {
      const canView =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "stok_menu") ||
        hasUserPermission(staff.role, staff.customPermissions, "menu_kedai");

      if (!canView) {
        return NextResponse.json(
          { ok: false, message: "Anda tidak memiliki izin mengakses Stok Menu." },
          { status: 403 }
        );
      }

      const canToggleMenu =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "menu_kedai");

      const admin = createSupabaseAdminClient();
      const [outletRes, catRes, prodRes, ingRes] = await Promise.all([
        admin
          .from("outlets")
          .select("id, name")
          .eq("id", staff.outletId)
          .maybeSingle(),
        admin
          .from("categories")
          .select("id, name")
          .eq("outlet_id", staff.outletId)
          .is("deleted_at", null)
          .order("sort_order", { ascending: true }),
        admin
          .from("products")
          .select("id, name, category_id, is_active, is_available")
          .eq("outlet_id", staff.outletId)
          .is("deleted_at", null)
          .order("name", { ascending: true }),
        admin
          .from("ingredients")
          .select("id, name, unit, current_stock, min_stock")
          .eq("outlet_id", staff.outletId)
          .is("deleted_at", null)
          .eq("is_active", true),
      ]);

      const categoryMap = new Map<string, string>();
      for (const c of catRes.data ?? []) {
        categoryMap.set(String(c.id), String(c.name));
      }

      const ingredientMap = new Map<
        string,
        { name: string; unit: string; currentStock: number; minStock: number }
      >();
      for (const ing of (ingRes.data ?? []) as Array<Record<string, unknown>>) {
        ingredientMap.set(String(ing.id), {
          name: String(ing.name ?? "Bahan"),
          unit: String(ing.unit ?? "pcs"),
          currentStock: Number(ing.current_stock ?? 0),
          minStock: Number(ing.min_stock ?? 0),
        });
      }

      const products = (prodRes.data ?? []) as Array<Record<string, unknown>>;
      const productIds = products.map((p) => String(p.id));
      const { data: recipeRows } =
        productIds.length > 0
          ? await admin
              .from("product_recipes")
              .select("product_id, ingredient_id, qty_per_portion")
              .in("product_id", productIds)
          : { data: [] };

      const recipesByProduct = new Map<string, RecipeIngredientSnapshot[]>();
      for (const r of (recipeRows ?? []) as Array<Record<string, unknown>>) {
        const pid = String(r.product_id ?? "");
        const ing = ingredientMap.get(String(r.ingredient_id ?? ""));
        if (!pid || !ing) continue;
        const list = recipesByProduct.get(pid) ?? [];
        list.push({
          ingredientName: ing.name,
          unit: ing.unit,
          currentStock: ing.currentStock,
          minStock: ing.minStock,
          qtyPerPortion: Number(r.qty_per_portion ?? 1),
        });
        recipesByProduct.set(pid, list);
      }

      const items = products.map((p) => {
        const id = String(p.id);
        const categoryId = p.category_id ? String(p.category_id) : "";
        const categoryName = categoryMap.get(categoryId) ?? "Menu";
        const isActive = Boolean(p.is_active);
        const isAvailable = Boolean(p.is_available);
        const recipes = recipesByProduct.get(id) ?? [];

        const evalRes = evaluateMenuIngredientStatus({
          isActive,
          isAvailable,
          recipes,
        });

        return {
          id,
          name: String(p.name ?? ""),
          categoryId,
          categoryName,
          isActive,
          isAvailable,
          alertLevel: evalRes.alertLevel,
          stockCount: evalRes.stockCount,
          limitingIngredientLabel: evalRes.limitingIngredientLabel,
          statusLabel: evalRes.statusLabel,
        };
      });

      return NextResponse.json({
        ok: true,
        outletId: staff.outletId,
        outletName: String(outletRes.data?.name ?? "Outlet"),
        canToggleMenu,
        items,
      });
    }
  );
}

export async function PATCH(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "menu_kedai",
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

      const parsed = toggleMenuStockSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data ketersediaan menu tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await toggleProductAvailabilityAction(parsed.data);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
