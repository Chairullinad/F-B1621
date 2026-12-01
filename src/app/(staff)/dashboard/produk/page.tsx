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
  const [products, categories, addonCatalog, outletRes] = await Promise.all([
    listProductsForOwner(),
    listCategoriesForOwner(),
    loadOutletAddonCatalog(staff.outletId, { includeInactiveGroups: true }),
    admin
      .from("outlets")
      .select("name")
      .eq("id", staff.outletId)
      .maybeSingle(),
  ]);

  return (
    <ProductManager
      initialProducts={products}
      categories={categories}
      initialAddonCatalog={addonCatalog}
      outletName={outletRes.data?.name ? String(outletRes.data.name) : undefined}
      canViewDashboard={hasUserPermission(
        staff.role,
        staff.customPermissions,
        "dashboard"
      )}
    />
  );
}
