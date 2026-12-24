import { ProductManager } from "@/components/dashboard/product-manager";
import { hasUserPermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadOutletAddonCatalog } from "@/server/addon-helpers";
import { requireStaffRole } from "@/server/auth";
import {
  listCategoriesForOwner,
  listProductsForOwner,
} from "@/server/master-data";

export const dynamic = "force-dynamic";

export default async function ProdukPage() {
  const staff = await requireStaffRole(["owner", "cashier"], "menu_kedai");
  const admin = createSupabaseAdminClient();
  const [products, categories, addonCatalog, outletRes, ingRes] =
    await Promise.all([
      listProductsForOwner(),
      listCategoriesForOwner(),
      loadOutletAddonCatalog(staff.outletId, { includeInactiveGroups: true }),
      admin
        .from("outlets")
        .select("name")
        .eq("id", staff.outletId)
        .maybeSingle(),
      admin
        .from("ingredients")
        .select("id, name, category, unit, current_stock, unit_cost, selling_price")
        .eq("outlet_id", staff.outletId)
        .is("deleted_at", null)
        .eq("is_active", true)
        .order("name", { ascending: true }),
    ]);

  const outletIngredients = (ingRes.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    category: String(row.category ?? "Bahan Umum"),
    unit: String(row.unit ?? "pcs"),
    current_stock: Number(row.current_stock ?? 0),
    unit_cost: Number(row.unit_cost ?? 0),
    selling_price: Number(row.selling_price ?? 0),
  }));

  return (
    <ProductManager
      initialProducts={products}
      categories={categories}
      initialAddonCatalog={addonCatalog}
      outletIngredients={outletIngredients}
      outletName={outletRes.data?.name ? String(outletRes.data.name) : undefined}
      canViewDashboard={hasUserPermission(
        staff.role,
        staff.customPermissions,
        "dashboard"
      )}
    />
  );
}
