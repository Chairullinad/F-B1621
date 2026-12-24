"use server";

import { revalidatePath, unstable_cache } from "next/cache";
import { z } from "zod";
import {
  calculateEffectiveUnitHpp,
  calculateWeightedAverageUnitCost,
  computeStockAfterDelta,
  roundStockQty,
  WAREHOUSE_UNITS,
} from "@/lib/central-warehouse";
import { parseWibDateRange, toWibDateString } from "@/lib/datetime";
import {
  applyLocationStockDelta,
  computeStorageStockDiscrepancy,
  normalizeStorageStock,
  reconcileStorageStockWithPhysicalTotal,
  sumStorageStock,
} from "@/lib/inventory-sync";
import { roundRupiah } from "@/lib/money";
import { resolveWritableOutletId } from "@/lib/outlets";
import {
  computeDefaultDueDateWib,
  formatSupplierPaymentTermLabel,
  isImmediateSettlementPaymentType,
  resolvePoPayoffCreditAccount,
  resolvePoReceiveCreditAccount,
} from "@/lib/supplier-po";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  CentralIngredientRow,
  CentralInventoryCategoryRow,
  IngredientRow,
  IngredientStorageStock,
  IngredientUnit,
  InventoryCategoryRow,
  InventoryCategoryScope,
  ProductRecipeRow,
  ProductRow,
  PurchaseOrderItemJson,
  PurchaseOrderRow,
  StockMovementRow,
  StockOpnameItemJson,
  StockOpnamePhase,
  StockOpnameRow,
  StockTransferRow,
  SupplierRow,
  UserRole,
  WarehouseLocation,
  WasteLogRow,
} from "@/lib/types/database";
import { requireStaffRole, type ActionResult, type AuthenticatedStaff } from "./auth";

function makeRefCode(prefix: string, dateYmd?: string): string {
  const ymd = (dateYmd ?? toWibDateString()).slice(2, 10).replace(/-/g, "");
  const rnd = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ymd}-${rnd}`;
}

export interface StaffSidebarBadges {
  pending_orders: number;
  pending_opnames: number;
  pending_transfers: number;
  incoming_warehouse_transfers: number;
  pending_central_requests: number;
  incoming_central_transfers: number;
  central_pending_opnames: number;
  central_low_stock: number;
  low_stock: number;
  lowStockItems: Array<{
    id: string;
    name: string;
    current_stock: number;
    min_stock: number;
    unit: string;
  }>;
}

export const getCentralSidebarBadges = unstable_cache(
  async (): Promise<{
    pending_central_requests: number;
    incoming_central_transfers: number;
    central_pending_opnames: number;
    central_low_stock: number;
  }> => {
    const admin = createSupabaseAdminClient();
    const [reqRes, trfRes, opRes, ingRes] = await Promise.all([
      admin
        .from("outlet_stock_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      admin
        .from("warehouse_transfers")
        .select("id", { count: "exact", head: true })
        .eq("target_type", "central")
        .eq("status", "pending_receipt"),
      admin
        .from("central_stock_opnames")
        .select("id", { count: "exact", head: true })
        .eq("status", "waiting_approval"),
      admin
        .from("central_ingredients")
        .select("current_stock, min_stock")
        .eq("is_active", true)
        .is("deleted_at", null),
    ]);

    const centralLowStock =
      ingRes.error || !ingRes.data
        ? 0
        : ingRes.data.filter(
          (i) => Number(i.current_stock ?? 0) <= Number(i.min_stock ?? 0)
        ).length;

    return {
      pending_central_requests: reqRes.error ? 0 : (reqRes.count ?? 0),
      incoming_central_transfers: trfRes.error ? 0 : (trfRes.count ?? 0),
      central_pending_opnames: opRes.error ? 0 : (opRes.count ?? 0),
      central_low_stock: centralLowStock,
    };
  },
  ["central_sidebar_badges"],
  { revalidate: 20, tags: ["sidebar_badges"] }
);

export const getStaffSidebarBadges = unstable_cache(
  async (outletId: string): Promise<StaffSidebarBadges> => {
    const admin = createSupabaseAdminClient();

    const [
      ordersRes,
      opnamesRes,
      transfersRes,
      incomingWarehouseRes,
      ingredientsRes,
      centralBadges,
    ] = await Promise.all([
      admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("outlet_id", outletId)
        .eq("status", "pending")
        .is("deleted_at", null),
      admin
        .from("stock_opnames")
        .select("id", { count: "exact", head: true })
        .eq("outlet_id", outletId)
        .eq("status", "waiting_approval"),
      admin
        .from("stock_transfers")
        .select("id", { count: "exact", head: true })
        .eq("outlet_id", outletId)
        .eq("status", "pending"),
      admin
        .from("warehouse_transfers")
        .select("id", { count: "exact", head: true })
        .eq("target_type", "outlet")
        .eq("target_outlet_id", outletId)
        .eq("status", "pending_receipt"),
      admin
        .from("ingredients")
        .select("current_stock, min_stock")
        .eq("outlet_id", outletId)
        .eq("is_active", true)
        .is("deleted_at", null),
      getCentralSidebarBadges().catch(() => ({
        pending_central_requests: 0,
        incoming_central_transfers: 0,
        central_pending_opnames: 0,
        central_low_stock: 0,
      })),
    ]);

    const lowStockCount = ((ingredientsRes.data ?? []) as Array<{
      current_stock: number;
      min_stock: number;
    }>).filter(
      (item) => Number(item.current_stock ?? 0) <= Number(item.min_stock ?? 0)
    ).length;

    const incomingWarehouseCount = incomingWarehouseRes.error
      ? 0
      : (incomingWarehouseRes.count ?? 0);

    return {
      pending_orders: ordersRes.count ?? 0,
      pending_opnames: opnamesRes.count ?? 0,
      pending_transfers: (transfersRes.count ?? 0) + incomingWarehouseCount,
      incoming_warehouse_transfers: incomingWarehouseCount,
      pending_central_requests: centralBadges.pending_central_requests,
      incoming_central_transfers: centralBadges.incoming_central_transfers,
      central_pending_opnames: centralBadges.central_pending_opnames,
      central_low_stock: centralBadges.central_low_stock,
      low_stock: lowStockCount,
      lowStockItems: [],
    };
  },
  ["staff_sidebar_badges"],
  { revalidate: 20, tags: ["sidebar_badges"] }
);

// ============================================================================
// 1. MASTER BAHAN BAKU & RESEP (BOM)
// ============================================================================

export interface InventoryPageData {
  pricingSchemaReady: boolean;
  categories: InventoryCategoryRow[];
  ingredients: IngredientRow[];
  movements: Array<StockMovementRow & { ingredient_name: string; unit: string }>;
  products: ProductRow[];
  recipes: Array<
    ProductRecipeRow & {
      ingredient_name: string;
      unit: string;
      unit_cost: number;
    }
  >;
}

export interface AddIngredientPageData {
  pricingSchemaReady: boolean;
  canManageCentral: boolean;
  activeOutletId: string | null;
  activeOutletName: string;
  outlets: Array<{ id: string; name: string }>;
  centralCategories: CentralInventoryCategoryRow[];
  centralIngredients: CentralIngredientRow[];
  outletCategories: InventoryCategoryRow[];
  outletIngredients: IngredientRow[];
  ingredients: IngredientRow[];
  categories: string[];
}

const DEFAULT_INGREDIENT_CATEGORIES = [
  "Sayur & Bumbu",
  "Daging & Ayam",
  "Bahan Bar & Minuman",
  "Sembako & Bahan Kering",
  "Packaging & Kemasan",
  "Bahan Umum",
] as const;

const DEFAULT_SUPPLIER_CATEGORIES = [
  "Daging & Ayam",
  "Sayur & Buah",
  "Bahan Bar & Minuman",
  "Sembako & Bumbu",
  "Packaging & Kemasan",
] as const;

function normalizeIngredientRow(row: Record<string, unknown>): IngredientRow {
  const base = row as unknown as IngredientRow;
  const currentStock = Number(row.current_stock ?? 0);
  const unitCost = Number(row.unit_cost ?? 0);
  return {
    ...base,
    current_stock: currentStock,
    min_stock: Number(row.min_stock ?? 0),
    unit_cost: unitCost,
    purchase_price:
      row.purchase_price !== undefined && row.purchase_price !== null
        ? Number(row.purchase_price)
        : unitCost,
    purchase_discount: Number(row.purchase_discount ?? 0),
    shipping_cost: Number(row.shipping_cost ?? 0),
    ppn_amount: Number(row.ppn_amount ?? 0),
    selling_price: Number(row.selling_price ?? 0),
    storage_stock: (row.storage_stock as IngredientStorageStock) ?? {
      gudang: currentStock,
      dapur: 0,
      bar: 0,
    },
  };
}

async function fetchInventoryCategoriesForOutlet(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  scope: InventoryCategoryScope;
  fallbackNames: ReadonlyArray<string>;
}): Promise<InventoryCategoryRow[]> {
  const { data, error } = await params.admin
    .from("inventory_categories")
    .select("*")
    .eq("outlet_id", params.outletId)
    .eq("scope", params.scope)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (!error && data && data.length > 0) {
    return data as InventoryCategoryRow[];
  }

  const defaults =
    params.scope === "ingredient"
      ? DEFAULT_INGREDIENT_CATEGORIES
      : DEFAULT_SUPPLIER_CATEGORIES;
  const merged = Array.from(
    new Set(
      [...params.fallbackNames, ...defaults]
        .map((n) => n.trim())
        .filter((n) => n.length > 0)
    )
  );
  const nowIso = new Date().toISOString();
  return merged.map((name, idx) => ({
    id: `fallback-${params.scope}-${idx}`,
    outlet_id: params.outletId,
    scope: params.scope,
    name,
    sort_order: idx + 1,
    is_active: true,
    created_at: nowIso,
    updated_at: nowIso,
    deleted_at: null,
  }));
}

export async function getInventoryPageData(): Promise<InventoryPageData> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory"
  );
  const admin = createSupabaseAdminClient();

  const [ingRes, movRes, prodRes, recRes] = await Promise.all([
    admin
      .from("ingredients")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("stock_movements")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .order("created_at", { ascending: false })
      .limit(120),
    admin
      .from("products")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("product_recipes")
      .select("*")
      .eq("outlet_id", staff.outletId),
  ]);

  const ingredients: IngredientRow[] = (
    (ingRes.data ?? []) as Array<Record<string, unknown>>
  ).map(normalizeIngredientRow);

  const pricingSchemaReady =
    ingRes.data && ingRes.data.length > 0
      ? Object.prototype.hasOwnProperty.call(ingRes.data[0], "selling_price")
      : !(await admin.from("ingredients").select("selling_price").limit(1))
        .error;

  const categories = await fetchInventoryCategoriesForOutlet({
    admin,
    outletId: staff.outletId,
    scope: "ingredient",
    fallbackNames: ingredients.map((i) => i.category),
  });

  const ingMap = new Map(ingredients.map((i) => [i.id, i]));

  const rawMovements = (movRes.data ?? []) as StockMovementRow[];
  const actorIds = Array.from(
    new Set(
      rawMovements
        .filter((m) => !m.created_by_name && m.created_by)
        .map((m) => String(m.created_by))
    )
  );
  const { data: actorProfiles } =
    actorIds.length > 0
      ? await admin
        .from("profiles")
        .select("id, full_name")
        .in("id", actorIds)
      : { data: [] };
  const actorNameMap = new Map(
    (actorProfiles ?? []).map((p) => [String(p.id), String(p.full_name)])
  );

  const movements = rawMovements.map((m) => {
    const ing = ingMap.get(m.ingredient_id);
    return {
      ...m,
      qty_delta: Number(m.qty_delta),
      stock_before: Number(m.stock_before),
      stock_after: Number(m.stock_after),
      created_by_name:
        m.created_by_name ||
        (m.created_by ? actorNameMap.get(m.created_by) : null) ||
        "Sistem / POS",
      ingredient_name: ing?.name ?? "Bahan Baku",
      unit: ing?.unit ?? "kg",
    };
  });

  const recipes = ((recRes.data ?? []) as ProductRecipeRow[]).map((r) => {
    const ing = ingMap.get(r.ingredient_id);
    return {
      ...r,
      qty_per_portion: Number(r.qty_per_portion),
      ingredient_name: ing?.name ?? "Bahan Baku",
      unit: ing?.unit ?? "kg",
      unit_cost: ing?.unit_cost ?? 0,
    };
  });

  return {
    pricingSchemaReady,
    categories,
    ingredients,
    movements,
    products: (prodRes.data ?? []) as ProductRow[],
    recipes,
  };
}

function canStaffManageOutletTarget(
  staff: Pick<AuthenticatedStaff, "role" | "outletId" | "selectedOutletId" | "customPermissions">,
  requestedOutletId?: string | null
): string | null {
  const canManageCentral =
    staff.role === "owner" ||
    Boolean(staff.customPermissions?.gudang_umum ?? staff.role === "warehouse");
  const requested = requestedOutletId?.trim() || null;
  if (canManageCentral && requested) {
    return requested;
  }
  return resolveWritableOutletId({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
    requestedOutletId,
  });
}

const createInventoryCategorySchema = z.object({
  scope: z.enum(["ingredient", "supplier"]),
  outletId: z.string().uuid().optional().nullable(),
  name: z
    .string()
    .trim()
    .min(2, "Nama kategori minimal 2 karakter.")
    .max(60, "Nama kategori maksimal 60 karakter."),
});

export async function createInventoryCategoryAction(
  input: z.infer<typeof createInventoryCategorySchema>
): Promise<ActionResult & { category?: InventoryCategoryRow }> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = createInventoryCategorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Nama kategori tidak valid.",
    };
  }

  const targetOutletId = canStaffManageOutletTarget(staff, parsed.data.outletId);
  if (!targetOutletId) {
    return { ok: false, message: "Anda tidak memiliki izin mengubah kategori outlet lain." };
  }

  const admin = createSupabaseAdminClient();
  const cleanName = parsed.data.name;

  const { data: existingRows, error: checkErr } = await admin
    .from("inventory_categories")
    .select("id, name")
    .eq("outlet_id", targetOutletId)
    .eq("scope", parsed.data.scope)
    .is("deleted_at", null);

  if (checkErr) {
    const msg = checkErr.message.toLowerCase();
    if (msg.includes("inventory_categories") || msg.includes("schema cache")) {
      return {
        ok: false,
        message:
          "Tabel inventory_categories belum tersedia. Jalankan migrasi 20261218000025_inventory_categories_and_supplier_payment_tempo.sql di Supabase terlebih dahulu.",
      };
    }
    return { ok: false, message: `Gagal membaca kategori: ${checkErr.message}` };
  }

  const duplicate = (existingRows ?? []).find(
    (r) => String(r.name).trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    return {
      ok: false,
      message: `Kategori "${cleanName}" sudah ada.`,
    };
  }

  const { data: created, error } = await admin
    .from("inventory_categories")
    .insert({
      outlet_id: targetOutletId,
      scope: parsed.data.scope,
      name: cleanName,
      sort_order: (existingRows?.length ?? 0) + 1,
      is_active: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      message: `Gagal menambah kategori: ${error?.message ?? "Unknown"}`,
    };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/tambah");
  revalidatePath("/dashboard/supplier");
  revalidatePath("/dashboard/opname");
  return {
    ok: true,
    category: created as InventoryCategoryRow,
    message: `Kategori "${cleanName}" berhasil ditambahkan.`,
  };
}

const updateInventoryCategorySchema = z.object({
  id: z.string().uuid("ID kategori tidak valid."),
  outletId: z.string().uuid().optional().nullable(),
  name: z
    .string()
    .trim()
    .min(2, "Nama kategori minimal 2 karakter.")
    .max(60, "Nama kategori maksimal 60 karakter."),
});

export async function updateInventoryCategoryAction(
  input: z.infer<typeof updateInventoryCategorySchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = updateInventoryCategorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data edit kategori tidak valid.",
    };
  }

  const targetOutletId = canStaffManageOutletTarget(staff, parsed.data.outletId);
  if (!targetOutletId) {
    return { ok: false, message: "Anda tidak memiliki izin mengubah kategori outlet lain." };
  }

  const admin = createSupabaseAdminClient();
  const cleanName = parsed.data.name;

  const { data: current } = await admin
    .from("inventory_categories")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("outlet_id", targetOutletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!current) {
    return { ok: false, message: "Kategori tidak ditemukan." };
  }

  const { data: siblings } = await admin
    .from("inventory_categories")
    .select("id, name")
    .eq("outlet_id", targetOutletId)
    .eq("scope", current.scope)
    .is("deleted_at", null);

  const duplicate = (siblings ?? []).find(
    (s) =>
      String(s.id) !== parsed.data.id &&
      String(s.name).trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    return {
      ok: false,
      message: `Nama kategori "${cleanName}" sudah digunakan.`,
    };
  }

  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from("inventory_categories")
    .update({ name: cleanName, updated_at: nowIso })
    .eq("id", parsed.data.id)
    .eq("outlet_id", targetOutletId);

  if (error) {
    return { ok: false, message: `Gagal memperbarui kategori: ${error.message}` };
  }

  // Sinkronkan nama kategori pada item terkait agar filter tetap konsisten
  const targetTable =
    current.scope === "ingredient" ? "ingredients" : "suppliers";
  await admin
    .from(targetTable)
    .update({ category: cleanName, updated_at: nowIso })
    .eq("outlet_id", targetOutletId)
    .eq("category", String(current.name))
    .is("deleted_at", null);

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/tambah");
  revalidatePath("/dashboard/supplier");
  revalidatePath("/dashboard/opname");
  return {
    ok: true,
    message: `Kategori "${String(current.name)}" diperbarui menjadi "${cleanName}".`,
  };
}

const deleteInventoryCategorySchema = z.object({
  id: z.string().uuid("ID kategori tidak valid."),
  outletId: z.string().uuid().optional().nullable(),
});

export async function deleteInventoryCategoryAction(
  input: z.infer<typeof deleteInventoryCategorySchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = deleteInventoryCategorySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "ID kategori tidak valid." };
  }

  const targetOutletId = canStaffManageOutletTarget(staff, parsed.data.outletId);
  if (!targetOutletId) {
    return { ok: false, message: "Anda tidak memiliki izin menghapus kategori outlet lain." };
  }

  const admin = createSupabaseAdminClient();
  const { data: current } = await admin
    .from("inventory_categories")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("outlet_id", targetOutletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!current) {
    return { ok: false, message: "Kategori tidak ditemukan." };
  }

  const { error } = await admin
    .from("inventory_categories")
    .update({
      deleted_at: new Date().toISOString(),
      is_active: false,
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", targetOutletId);

  if (error) {
    return { ok: false, message: `Gagal menghapus kategori: ${error.message}` };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/tambah");
  revalidatePath("/dashboard/supplier");
  revalidatePath("/dashboard/opname");
  return {
    ok: true,
    message: `Kategori "${String(current.name)}" berhasil dihapus.`,
  };
}

export async function getAddIngredientPageData(): Promise<AddIngredientPageData> {
  const staff = await requireStaffRole(["owner", "warehouse"], "inventory");
  const admin = createSupabaseAdminClient();

  const canManageCentral =
    staff.role === "owner" ||
    Boolean(staff.customPermissions?.gudang_umum ?? staff.role === "warehouse");
  const activeOutletId =
    staff.role === "owner" ? staff.selectedOutletId : staff.outletId;

  const [
    outletsRes,
    centralCatRes,
    centralIngRes,
    outletCatRes,
    outletIngRes,
    pricingCheckRes,
  ] = await Promise.all([
    admin
      .from("outlets")
      .select("id, name")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    canManageCentral
      ? admin
        .from("central_inventory_categories")
        .select("*")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    canManageCentral
      ? admin
        .from("central_ingredients")
        .select("*")
        .is("deleted_at", null)
        .eq("is_active", true)
        .order("name", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    canManageCentral
      ? admin
        .from("inventory_categories")
        .select("*")
        .eq("scope", "ingredient")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
      : admin
        .from("inventory_categories")
        .select("*")
        .eq("outlet_id", staff.outletId)
        .eq("scope", "ingredient")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    canManageCentral
      ? admin
        .from("ingredients")
        .select("*")
        .is("deleted_at", null)
        .eq("is_active", true)
        .order("name", { ascending: true })
      : admin
        .from("ingredients")
        .select("*")
        .eq("outlet_id", staff.outletId)
        .is("deleted_at", null)
        .eq("is_active", true)
        .order("name", { ascending: true }),
    admin.from("ingredients").select("selling_price").limit(1),
  ]);

  const outlets = (outletsRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const activeOutletName = activeOutletId
    ? outlets.find((o) => o.id === activeOutletId)?.name ?? "Outlet Aktif"
    : "Gudang Umum (Pusat)";

  const centralCategories = (centralCatRes.error
    ? []
    : (centralCatRes.data ?? [])) as CentralInventoryCategoryRow[];

  const centralIngredients = (
    centralIngRes.error
      ? []
      : ((centralIngRes.data ?? []) as Array<Record<string, unknown>>)
  ).map((row) => {
    const base = row as unknown as CentralIngredientRow;
    const unitCost = Number(row.unit_cost ?? 0);
    return {
      ...base,
      current_stock: Number(row.current_stock ?? 0),
      min_stock: Number(row.min_stock ?? 0),
      unit_cost: unitCost,
      purchase_price:
        row.purchase_price !== undefined && row.purchase_price !== null
          ? Number(row.purchase_price)
          : unitCost,
      purchase_discount: Number(row.purchase_discount ?? 0),
      shipping_cost: Number(row.shipping_cost ?? 0),
      ppn_amount: Number(row.ppn_amount ?? 0),
      selling_price: Number(row.selling_price ?? 0),
    };
  });

  const outletCategories = (outletCatRes.error
    ? []
    : (outletCatRes.data ?? [])) as InventoryCategoryRow[];

  const outletIngredients: IngredientRow[] = (
    (outletIngRes.data ?? []) as Array<Record<string, unknown>>
  ).map(normalizeIngredientRow);

  const scopedOutletIngredients = activeOutletId
    ? outletIngredients.filter((i) => i.outlet_id === activeOutletId)
    : outletIngredients;

  const categories = Array.from(
    new Set([
      ...DEFAULT_INGREDIENT_CATEGORIES,
      ...outletCategories.map((c) => c.name.trim()),
      ...centralCategories.map((c) => c.name.trim()),
      ...outletIngredients.map((i) => i.category.trim()),
    ].filter((c) => c.length > 0))
  ).sort((a, b) => a.localeCompare(b, "id"));

  return {
    pricingSchemaReady: !pricingCheckRes.error,
    canManageCentral,
    activeOutletId,
    activeOutletName,
    outlets,
    centralCategories,
    centralIngredients,
    outletCategories,
    outletIngredients,
    ingredients: scopedOutletIngredients,
    categories,
  };
}

const warehouseUnitEnum = z.enum(
  WAREHOUSE_UNITS as unknown as [IngredientUnit, ...IngredientUnit[]]
);

const submitUnifiedIngredientSchema = z.object({
  mode: z.enum(["manual", "existing"]),
  targetType: z.enum(["central", "outlet"]),
  targetOutletId: z.string().uuid().optional().nullable(),
  outletLocation: z
    .enum(["Gudang Utama", "Dapur Utama", "Bar Minuman"])
    .default("Gudang Utama"),
  existingSourceType: z.enum(["central", "outlet"]).optional().nullable(),
  existingItemId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2, "Nama bahan minimal 2 karakter.").max(120),
  category: z.string().trim().min(2, "Kategori wajib dipilih.").max(60),
  unit: warehouseUnitEnum,
  qty: z.number().min(0, "Jumlah stok tidak boleh negatif."),
  minStock: z.number().min(0, "Batas minimum tidak boleh negatif."),
  purchasePrice: z.number().int().min(0, "Harga beli tidak boleh negatif."),
  purchaseDiscount: z.number().int().min(0).default(0),
  shippingCost: z.number().int().min(0).default(0),
  ppnAmount: z.number().int().min(0).default(0),
  sellingPrice: z.number().int().min(0).default(0),
  fundingSource: z
    .enum(["penyesuaian", "belanja_tunai", "belanja_transfer"])
    .default("penyesuaian"),
  notes: z.string().trim().max(250).optional(),
});

export async function submitUnifiedIngredientInputAction(
  rawInput: z.input<typeof submitUnifiedIngredientSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"], "inventory");
  const parsed = submitUnifiedIngredientSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data input bahan tidak valid.",
    };
  }

  const data = parsed.data;
  const canManageCentral =
    staff.role === "owner" ||
    Boolean(staff.customPermissions?.gudang_umum ?? staff.role === "warehouse");

  const effectiveUnitCost = calculateEffectiveUnitHpp({
    purchasePrice: data.purchasePrice,
    purchaseDiscount: data.purchaseDiscount,
    shippingCost: data.shippingCost,
    ppnAmount: data.ppnAmount,
  });

  const admin = createSupabaseAdminClient();
  const hasExtendedPricing =
    data.sellingPrice > 0 ||
    data.purchaseDiscount > 0 ||
    data.shippingCost > 0 ||
    data.ppnAmount > 0;

  if (data.targetType === "central") {
    if (!canManageCentral) {
      return {
        ok: false,
        message: "Anda tidak memiliki izin menginput barang ke Gudang Umum.",
      };
    }

    // Pastikan kategori ada di central_inventory_categories
    const { data: centralCats, error: catErr } = await admin
      .from("central_inventory_categories")
      .select("id, name")
      .is("deleted_at", null);

    if (catErr) {
      return {
        ok: false,
        message:
          "Tabel Gudang Umum belum dimigrasi di Supabase. Jalankan migrasi 20261218000026 terlebih dahulu.",
      };
    }

    let matchedCat = (centralCats ?? []).find(
      (c) =>
        String(c.name).trim().toLowerCase() ===
        data.category.trim().toLowerCase()
    );
    if (!matchedCat) {
      const { data: createdCat, error: createCatErr } = await admin
        .from("central_inventory_categories")
        .insert({
          name: data.category.trim(),
          sort_order: (centralCats?.length ?? 0) + 1,
          is_active: true,
          created_by: staff.userId,
          created_by_name: staff.fullName,
        })
        .select("id, name")
        .single();
      if (createCatErr || !createdCat) {
        return {
          ok: false,
          message: `Gagal menyiapkan kategori Gudang Umum: ${createCatErr?.message ?? "Unknown"}`,
        };
      }
      matchedCat = createdCat;
    }

    const { data: allCentral } = await admin
      .from("central_ingredients")
      .select("*")
      .is("deleted_at", null);

    const existingCentral =
      data.mode === "existing" &&
        data.existingSourceType === "central" &&
        data.existingItemId
        ? (allCentral ?? []).find(
          (r) => String(r.id) === data.existingItemId
        )
        : (allCentral ?? []).find(
          (r) =>
            String(r.name).trim().toLowerCase() ===
            data.name.trim().toLowerCase() &&
            String(r.unit).trim().toLowerCase() ===
            data.unit.trim().toLowerCase()
        );

    if (existingCentral && data.mode === "manual") {
      return {
        ok: false,
        message: `Barang "${String(existingCentral.name)}" sudah terdaftar di Gudang Umum. Pilih mode "Ambil Bahan yang Sudah Ada" untuk menambah stok atau memperbarui harga.`,
      };
    }

    const qtyDelta = roundStockQty(data.qty);

    if (existingCentral) {
      const before = Number(existingCentral.current_stock ?? 0);
      const after = computeStockAfterDelta(before, qtyDelta);
      const nextUnitCost =
        qtyDelta > 0
          ? calculateWeightedAverageUnitCost({
            existingQty: before,
            existingUnitCost: Number(existingCentral.unit_cost ?? 0),
            incomingQty: qtyDelta,
            incomingUnitCost: effectiveUnitCost,
          })
          : effectiveUnitCost;

      const baseUpdate = {
        name: data.name,
        category_id: matchedCat.id,
        category: matchedCat.name,
        unit: data.unit,
        current_stock: after,
        min_stock: roundStockQty(data.minStock),
        unit_cost: nextUnitCost,
        updated_by: staff.userId,
        updated_at: new Date().toISOString(),
      };

      let { error: updErr } = await admin
        .from("central_ingredients")
        .update({
          ...baseUpdate,
          purchase_price: data.purchasePrice,
          purchase_discount: data.purchaseDiscount,
          shipping_cost: data.shippingCost,
          ppn_amount: data.ppnAmount,
          selling_price: data.sellingPrice,
        })
        .eq("id", existingCentral.id);

      if (updErr && isMissingOutletPricingColumnError(updErr.message)) {
        if (hasExtendedPricing) {
          return {
            ok: false,
            message:
              "Harga Jual / Diskon / Ongkir / PPN belum tersimpan karena migrasi database 20261219000027_inventory_pricing_and_margin_columns.sql belum dijalankan di Supabase.",
          };
        }
        const retry = await admin
          .from("central_ingredients")
          .update(baseUpdate)
          .eq("id", existingCentral.id);
        updErr = retry.error;
      }

      if (updErr) {
        return {
          ok: false,
          message: `Gagal memperbarui barang Gudang Umum: ${updErr.message}`,
        };
      }

      if (qtyDelta > 0) {
        await admin.from("central_stock_movements").insert({
          central_ingredient_id: existingCentral.id,
          movement_type: "manual_adjustment",
          qty_delta: qtyDelta,
          stock_before: before,
          stock_after: after,
          unit_cost: effectiveUnitCost,
          total_cost: roundRupiah(qtyDelta * effectiveUnitCost),
          reference_type: "unified_input",
          reference_id: String(existingCentral.id),
          reference_no: makeRefCode("INP-CTR"),
          notes:
            data.notes?.trim() ||
            `Input stok & harga barang Gudang Umum`,
          created_by: staff.userId,
          created_by_name: staff.fullName,
        });
      }

      revalidatePath("/dashboard/gudang-umum");
      revalidatePath("/dashboard/gudang-umum/distribusi");
      revalidatePath("/dashboard/gudang-umum/kartu-stok");
      revalidatePath("/dashboard/inventory");
      revalidatePath("/dashboard/inventory/tambah");
      revalidatePath("/dashboard/transfer-stok");
      return {
        ok: true,
        message:
          qtyDelta > 0
            ? `Stok "${data.name}" di Gudang Umum bertambah +${qtyDelta} ${data.unit} (total ${after} ${data.unit}) & harga diperbarui.`
            : `Harga & detail "${data.name}" di Gudang Umum berhasil diperbarui.`,
      };
    }

    // Buat item baru di Gudang Umum
    const baseInsert = {
      name: data.name,
      category_id: matchedCat.id,
      category: matchedCat.name,
      unit: data.unit,
      current_stock: qtyDelta,
      min_stock: roundStockQty(data.minStock),
      unit_cost: effectiveUnitCost,
      is_active: true,
      created_by: staff.userId,
      created_by_name: staff.fullName,
      updated_by: staff.userId,
    };

    let { data: inserted, error: insErr } = await admin
      .from("central_ingredients")
      .insert({
        ...baseInsert,
        purchase_price: data.purchasePrice,
        purchase_discount: data.purchaseDiscount,
        shipping_cost: data.shippingCost,
        ppn_amount: data.ppnAmount,
        selling_price: data.sellingPrice,
      })
      .select("id")
      .single();

    if (insErr && isMissingOutletPricingColumnError(insErr.message)) {
      if (hasExtendedPricing) {
        return {
          ok: false,
          message:
            "Harga Jual / Diskon / Ongkir / PPN belum tersimpan karena migrasi database 20261219000027_inventory_pricing_and_margin_columns.sql belum dijalankan di Supabase.",
        };
      }
      const retry = await admin
        .from("central_ingredients")
        .insert(baseInsert)
        .select("id")
        .single();
      inserted = retry.data;
      insErr = retry.error;
    }

    if (insErr || !inserted) {
      return {
        ok: false,
        message: `Gagal menyimpan ke Gudang Umum: ${insErr?.message ?? "Unknown"}`,
      };
    }

    if (qtyDelta > 0) {
      await admin.from("central_stock_movements").insert({
        central_ingredient_id: inserted.id,
        movement_type: "initial_stock",
        qty_delta: qtyDelta,
        stock_before: 0,
        stock_after: qtyDelta,
        unit_cost: effectiveUnitCost,
        total_cost: roundRupiah(qtyDelta * effectiveUnitCost),
        reference_type: "central_ingredient",
        reference_id: String(inserted.id),
        reference_no: makeRefCode("INIT-CTR"),
        notes: data.notes?.trim() || "Input barang baru Gudang Umum",
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    }

    revalidatePath("/dashboard/gudang-umum");
    revalidatePath("/dashboard/gudang-umum/distribusi");
    revalidatePath("/dashboard/gudang-umum/kartu-stok");
    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard/inventory/tambah");
    revalidatePath("/dashboard/transfer-stok");
    return {
      ok: true,
      message: `Barang "${data.name}" berhasil ditambahkan ke Gudang Umum.`,
    };
  }

  // Target = Outlet
  const resolvedOutletId = canStaffManageOutletTarget(staff, data.targetOutletId);
  if (!resolvedOutletId) {
    return {
      ok: false,
      message: "Outlet tujuan tidak valid atau Anda tidak memiliki akses.",
    };
  }

  const { data: outletRow } = await admin
    .from("outlets")
    .select("id, name")
    .eq("id", resolvedOutletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!outletRow) {
    return { ok: false, message: "Outlet tujuan tidak ditemukan." };
  }

  // Pastikan kategori tercatat di inventory_categories outlet jika tabel ada
  const { data: outletCats, error: outletCatErr } = await admin
    .from("inventory_categories")
    .select("id, name")
    .eq("outlet_id", resolvedOutletId)
    .eq("scope", "ingredient")
    .is("deleted_at", null);

  if (!outletCatErr) {
    const existsCat = (outletCats ?? []).some(
      (c) =>
        String(c.name).trim().toLowerCase() ===
        data.category.trim().toLowerCase()
    );
    if (!existsCat) {
      await admin.from("inventory_categories").insert({
        outlet_id: resolvedOutletId,
        scope: "ingredient",
        name: data.category.trim(),
        sort_order: (outletCats?.length ?? 0) + 1,
        is_active: true,
      });
    }
  }

  const { data: outletIngs } = await admin
    .from("ingredients")
    .select("*")
    .eq("outlet_id", resolvedOutletId)
    .is("deleted_at", null);

  const existingOutletIng =
    data.mode === "existing" &&
      data.existingSourceType === "outlet" &&
      data.existingItemId
      ? (outletIngs ?? []).find((r) => String(r.id) === data.existingItemId)
      : (outletIngs ?? []).find(
        (r) =>
          String(r.name).trim().toLowerCase() ===
          data.name.trim().toLowerCase() &&
          String(r.unit).trim().toLowerCase() ===
          data.unit.trim().toLowerCase()
      );

  if (existingOutletIng && data.mode === "manual") {
    return {
      ok: false,
      message: `Bahan "${String(existingOutletIng.name)}" sudah ada di ${String(outletRow.name)}. Pilih mode "Ambil Bahan yang Sudah Ada" untuk menambah stok atau memperbarui harga.`,
    };
  }

  const qtyDelta = roundStockQty(data.qty);
  const entryDate = toWibDateString();
  const totalCost = roundRupiah(qtyDelta * effectiveUnitCost);

  if (existingOutletIng) {
    const before = Number(existingOutletIng.current_stock ?? 0);
    const deltaRes =
      qtyDelta > 0
        ? applyLocationStockDelta({
          currentStock: before,
          storageStock:
            existingOutletIng.storage_stock as IngredientStorageStock | null,
          location: data.outletLocation,
          qtyDelta,
        })
        : {
          ok: true as const,
          stockBefore: before,
          stockAfter: before,
          storageStock:
            (existingOutletIng.storage_stock as IngredientStorageStock | null) ?? {
              gudang: before,
              dapur: 0,
              bar: 0,
            },
        };

    if (!deltaRes.ok) {
      return deltaRes;
    }

    const nextUnitCost =
      qtyDelta > 0
        ? calculateWeightedAverageUnitCost({
          existingQty: before,
          existingUnitCost: Number(existingOutletIng.unit_cost ?? 0),
          incomingQty: qtyDelta,
          incomingUnitCost: effectiveUnitCost,
        })
        : effectiveUnitCost;

    const baseUpdate = {
      name: data.name,
      category: data.category,
      unit: data.unit,
      current_stock: deltaRes.stockAfter,
      min_stock: roundStockQty(data.minStock),
      unit_cost: nextUnitCost,
      storage_stock: deltaRes.storageStock,
      updated_at: new Date().toISOString(),
    };

    let { error: updErr } = await admin
      .from("ingredients")
      .update({
        ...baseUpdate,
        purchase_price: data.purchasePrice,
        purchase_discount: data.purchaseDiscount,
        shipping_cost: data.shippingCost,
        ppn_amount: data.ppnAmount,
        selling_price: data.sellingPrice,
      })
      .eq("id", existingOutletIng.id)
      .eq("outlet_id", resolvedOutletId);

    if (updErr && isMissingOutletPricingColumnError(updErr.message)) {
      if (hasExtendedPricing) {
        return {
          ok: false,
          message:
            "Harga Jual / Diskon / Ongkir / PPN belum tersimpan karena migrasi database 20261219000027_inventory_pricing_and_margin_columns.sql belum dijalankan di Supabase.",
        };
      }
      const retry = await admin
        .from("ingredients")
        .update(baseUpdate)
        .eq("id", existingOutletIng.id)
        .eq("outlet_id", resolvedOutletId);
      updErr = retry.error;
    }

    if (updErr) {
      return {
        ok: false,
        message: `Gagal memperbarui bahan di ${String(outletRow.name)}: ${updErr.message}`,
      };
    }

    if (qtyDelta > 0) {
      const refNo = makeRefCode("STK-IN", entryDate);
      let journalId: string | null = null;
      if (totalCost > 0) {
        const creditAccount =
          data.fundingSource === "belanja_tunai"
            ? "Kas Tunai"
            : data.fundingSource === "belanja_transfer"
              ? "Bank / Transfer"
              : "Penyesuaian Persediaan";
        const { data: insertedJournal } = await admin
          .from("accounting_journals")
          .insert({
            outlet_id: resolvedOutletId,
            journal_no: makeRefCode("JV-STK", entryDate),
            entry_date: entryDate,
            description: `Input Stok ${data.name} (+${qtyDelta} ${data.unit} ke ${data.outletLocation})`,
            debit_account: "Persediaan Bahan Baku",
            credit_account: creditAccount,
            amount: totalCost,
            source_type: "stock_in",
            reference_id: refNo,
            created_by: staff.userId,
          })
          .select("id")
          .single();
        journalId = insertedJournal?.id ? String(insertedJournal.id) : null;
      }

      await admin.from("stock_movements").insert({
        outlet_id: resolvedOutletId,
        ingredient_id: existingOutletIng.id,
        movement_type: "stock_in",
        qty_delta: qtyDelta,
        stock_before: deltaRes.stockBefore,
        stock_after: deltaRes.stockAfter,
        unit_cost: effectiveUnitCost,
        total_cost: totalCost,
        location: data.outletLocation,
        journal_id: journalId,
        reference_type: data.fundingSource,
        reference_id: refNo,
        notes:
          data.notes?.trim() ||
          `[${data.outletLocation}] Input stok & harga dari bahan tersedia`,
        created_by: staff.userId,
      });
    }

    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard/inventory/tambah");
    revalidatePath("/dashboard/inventory/kartu-stok");
    revalidatePath("/dashboard/transfer-stok");
    revalidatePath("/dashboard/keuangan");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message:
        qtyDelta > 0
          ? `Stok "${data.name}" di ${String(outletRow.name)} (${data.outletLocation}) bertambah +${qtyDelta} ${data.unit} & harga diperbarui.`
          : `Harga & detail "${data.name}" di ${String(outletRow.name)} berhasil diperbarui.`,
    };
  }

  // Buat bahan baru di Outlet tujuan
  const storageStock: IngredientStorageStock = {
    gudang: data.outletLocation === "Gudang Utama" ? qtyDelta : 0,
    dapur: data.outletLocation === "Dapur Utama" ? qtyDelta : 0,
    bar: data.outletLocation === "Bar Minuman" ? qtyDelta : 0,
  };

  const baseInsert = {
    outlet_id: resolvedOutletId,
    name: data.name,
    category: data.category,
    unit: data.unit,
    current_stock: qtyDelta,
    min_stock: roundStockQty(data.minStock),
    unit_cost: effectiveUnitCost,
    storage_stock: storageStock,
    is_active: true,
  };

  let { data: created, error: createErr } = await admin
    .from("ingredients")
    .insert({
      ...baseInsert,
      purchase_price: data.purchasePrice,
      purchase_discount: data.purchaseDiscount,
      shipping_cost: data.shippingCost,
      ppn_amount: data.ppnAmount,
      selling_price: data.sellingPrice,
    })
    .select("*")
    .single();

  if (createErr && isMissingOutletPricingColumnError(createErr.message)) {
    if (hasExtendedPricing) {
      return {
        ok: false,
        message:
          "Harga Jual / Diskon / Ongkir / PPN belum tersimpan karena migrasi database 20261219000027_inventory_pricing_and_margin_columns.sql belum dijalankan di Supabase.",
      };
    }
    const retry = await admin
      .from("ingredients")
      .insert(baseInsert)
      .select("*")
      .single();
    created = retry.data;
    createErr = retry.error;
  }

  if (createErr || !created) {
    return {
      ok: false,
      message: `Gagal menambah bahan baku ke ${String(outletRow.name)}: ${createErr?.message ?? "Unknown"}`,
    };
  }

  if (qtyDelta > 0) {
    const refNo = makeRefCode("INIT-OUT", entryDate);
    let journalId: string | null = null;
    if (totalCost > 0 && data.fundingSource !== "penyesuaian") {
      const creditAccount =
        data.fundingSource === "belanja_tunai"
          ? "Kas Tunai"
          : "Bank / Transfer";
      const { data: insertedJournal } = await admin
        .from("accounting_journals")
        .insert({
          outlet_id: resolvedOutletId,
          journal_no: makeRefCode("JV-STK", entryDate),
          entry_date: entryDate,
          description: `Belanja Bahan Baru ${data.name} (+${qtyDelta} ${data.unit} ke ${data.outletLocation})`,
          debit_account: "Persediaan Bahan Baku",
          credit_account: creditAccount,
          amount: totalCost,
          source_type: "stock_in",
          reference_id: refNo,
          created_by: staff.userId,
        })
        .select("id")
        .single();
      journalId = insertedJournal?.id ? String(insertedJournal.id) : null;
    }

    await admin.from("stock_movements").insert({
      outlet_id: resolvedOutletId,
      ingredient_id: created.id,
      movement_type: "manual_adjustment",
      qty_delta: qtyDelta,
      stock_before: 0,
      stock_after: qtyDelta,
      unit_cost: effectiveUnitCost,
      total_cost: totalCost,
      location: data.outletLocation,
      journal_id: journalId,
      reference_type: "initial_stock",
      reference_id: String(created.id),
      notes:
        data.notes?.trim() ||
        `[${data.outletLocation}] Stok awal bahan baku baru`,
      created_by: staff.userId,
    });
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/tambah");
  revalidatePath("/dashboard/inventory/kartu-stok");
  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Bahan baku "${data.name}" berhasil disimpan ke ${String(outletRow.name)} (${data.outletLocation}).`,
  };
}

const createIngredientSchema = z.object({
  name: z.string().trim().min(2, "Nama bahan minimal 2 karakter.").max(80),
  category: z.string().trim().min(2).max(50),
  unit: z.enum(["kg", "gram", "liter", "ml", "pcs", "porsi", "pack", "dus", "botol", "kaleng"]),
  currentStock: z.number().min(0, "Stok awal tidak boleh negatif."),
  minStock: z.number().min(0, "Stok minimum tidak boleh negatif."),
  unitCost: z.number().int().min(0, "Harga satuan tidak boleh negatif."),
  purchasePrice: z.number().int().min(0).optional(),
  purchaseDiscount: z.number().int().min(0).optional(),
  shippingCost: z.number().int().min(0).optional(),
  ppnAmount: z.number().int().min(0).optional(),
  sellingPrice: z.number().int().min(0).optional(),
});

function isMissingOutletPricingColumnError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("purchase_price") ||
    lower.includes("purchase_discount") ||
    lower.includes("shipping_cost") ||
    lower.includes("ppn_amount") ||
    lower.includes("selling_price") ||
    lower.includes("schema cache")
  );
}

export async function createIngredientAction(
  input: z.infer<typeof createIngredientSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = createIngredientSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { name, category, unit, currentStock, minStock, unitCost } =
    parsed.data;
  const purchasePrice = parsed.data.purchasePrice ?? unitCost;
  const purchaseDiscount = parsed.data.purchaseDiscount ?? 0;
  const shippingCost = parsed.data.shippingCost ?? 0;
  const ppnAmount = parsed.data.ppnAmount ?? 0;
  const sellingPrice = parsed.data.sellingPrice ?? 0;
  const effectiveUnitCost =
    parsed.data.purchasePrice !== undefined
      ? calculateEffectiveUnitHpp({
        purchasePrice,
        purchaseDiscount,
        shippingCost,
        ppnAmount,
      })
      : unitCost;

  const basePayload = {
    outlet_id: staff.outletId,
    name,
    category,
    unit,
    current_stock: currentStock,
    min_stock: minStock,
    unit_cost: effectiveUnitCost,
    storage_stock: {
      gudang: currentStock,
      dapur: 0,
      bar: 0,
    },
    is_active: true,
  };

  let { data: created, error } = await admin
    .from("ingredients")
    .insert({
      ...basePayload,
      purchase_price: purchasePrice,
      purchase_discount: purchaseDiscount,
      shipping_cost: shippingCost,
      ppn_amount: ppnAmount,
      selling_price: sellingPrice,
    })
    .select("*")
    .single();

  if (error && isMissingOutletPricingColumnError(error.message)) {
    if (
      sellingPrice > 0 ||
      purchaseDiscount > 0 ||
      shippingCost > 0 ||
      ppnAmount > 0
    ) {
      return {
        ok: false,
        message:
          "Harga Jual / Diskon / Ongkir / PPN belum tersimpan karena migrasi database 20261219000027_inventory_pricing_and_margin_columns.sql belum dijalankan di Supabase.",
      };
    }
    const retry = await admin
      .from("ingredients")
      .insert(basePayload)
      .select("*")
      .single();
    created = retry.data;
    error = retry.error;
  }

  if (error || !created) {
    return {
      ok: false,
      message: `Gagal menambah bahan baku: ${error?.message ?? "Unknown"}`,
    };
  }

  if (currentStock > 0) {
    const totalCost = roundRupiah(currentStock * effectiveUnitCost);
    await admin.from("stock_movements").insert({
      outlet_id: staff.outletId,
      ingredient_id: created.id,
      movement_type: "manual_adjustment",
      qty_delta: currentStock,
      stock_before: 0,
      stock_after: currentStock,
      unit_cost: effectiveUnitCost,
      total_cost: totalCost,
      location: "Gudang Utama",
      reference_type: "initial_stock",
      reference_id: created.id,
      notes: "Stok awal bahan baku baru",
      created_by: staff.userId,
    });
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/tambah");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Bahan baku "${name}" berhasil ditambahkan.`,
  };
}

const updateIngredientSchema = z.object({
  id: z.string().uuid("ID bahan baku tidak valid."),
  name: z.string().trim().min(2, "Nama bahan minimal 2 karakter.").max(80),
  category: z.string().trim().min(2).max(50),
  unit: z.enum(["kg", "gram", "liter", "ml", "pcs", "porsi", "pack", "dus", "botol", "kaleng"]),
  minStock: z.number().min(0, "Stok minimum tidak boleh negatif."),
  unitCost: z.number().int().min(0, "Harga satuan tidak boleh negatif."),
  purchasePrice: z.number().int().min(0).optional(),
  purchaseDiscount: z.number().int().min(0).optional(),
  shippingCost: z.number().int().min(0).optional(),
  ppnAmount: z.number().int().min(0).optional(),
  sellingPrice: z.number().int().min(0).optional(),
});

export async function updateIngredientAction(
  input: z.infer<typeof updateIngredientSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = updateIngredientSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data edit bahan tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { id, name, category, unit, minStock, unitCost } = parsed.data;
  const purchasePrice = parsed.data.purchasePrice ?? unitCost;
  const purchaseDiscount = parsed.data.purchaseDiscount ?? 0;
  const shippingCost = parsed.data.shippingCost ?? 0;
  const ppnAmount = parsed.data.ppnAmount ?? 0;
  const sellingPrice = parsed.data.sellingPrice ?? 0;
  const effectiveUnitCost =
    parsed.data.purchasePrice !== undefined
      ? calculateEffectiveUnitHpp({
        purchasePrice,
        purchaseDiscount,
        shippingCost,
        ppnAmount,
      })
      : unitCost;

  const { data: existing } = await admin
    .from("ingredients")
    .select("id")
    .eq("id", id)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Bahan baku tidak ditemukan." };
  }

  const baseUpdate = {
    name,
    category,
    unit,
    min_stock: minStock,
    unit_cost: effectiveUnitCost,
    updated_at: new Date().toISOString(),
  };

  let { error } = await admin
    .from("ingredients")
    .update({
      ...baseUpdate,
      purchase_price: purchasePrice,
      purchase_discount: purchaseDiscount,
      shipping_cost: shippingCost,
      ppn_amount: ppnAmount,
      selling_price: sellingPrice,
    })
    .eq("id", id)
    .eq("outlet_id", staff.outletId);

  if (error && isMissingOutletPricingColumnError(error.message)) {
    if (
      sellingPrice > 0 ||
      purchaseDiscount > 0 ||
      shippingCost > 0 ||
      ppnAmount > 0
    ) {
      return {
        ok: false,
        message:
          "Harga Jual / Diskon / Ongkir / PPN belum tersimpan karena migrasi database 20261219000027_inventory_pricing_and_margin_columns.sql belum dijalankan di Supabase.",
      };
    }
    const retry = await admin
      .from("ingredients")
      .update(baseUpdate)
      .eq("id", id)
      .eq("outlet_id", staff.outletId);
    error = retry.error;
  }

  if (error) {
    return { ok: false, message: `Gagal mengubah bahan: ${error.message}` };
  }

  // Sinkronkan harga jual Menu Kedai jika harga jual master barang di outlet diubah
  if (sellingPrice > 0) {
    try {
      await admin
        .from("products")
        .update({
          price: sellingPrice,
          updated_at: new Date().toISOString(),
        })
        .eq("outlet_id", staff.outletId)
        .eq("linked_ingredient_id", id)
        .is("deleted_at", null);
    } catch {
      // Abaikan jika kolom linked_ingredient_id belum dimigrasi
    }
  }

  // Perbarui cogs_estimate pada produk yang memakai bahan ini
  const { data: affectedRecipes } = await admin
    .from("product_recipes")
    .select("product_id")
    .eq("outlet_id", staff.outletId)
    .eq("ingredient_id", id);

  const productIds = Array.from(
    new Set((affectedRecipes ?? []).map((r) => String(r.product_id)))
  );
  if (productIds.length > 0) {
    const [{ data: allRecs }, { data: allIngs }] = await Promise.all([
      admin
        .from("product_recipes")
        .select("product_id, ingredient_id, qty_per_portion")
        .eq("outlet_id", staff.outletId)
        .in("product_id", productIds),
      admin
        .from("ingredients")
        .select("id, unit_cost")
        .eq("outlet_id", staff.outletId)
        .is("deleted_at", null),
    ]);
    const costByIng = new Map(
      (allIngs ?? []).map((row) => [String(row.id), Number(row.unit_cost ?? 0)])
    );
    const nowIso = new Date().toISOString();
    await Promise.all(
      productIds.map((pid) => {
        const est = roundRupiah(
          (allRecs ?? [])
            .filter((r) => String(r.product_id) === pid)
            .reduce(
              (sum, r) =>
                sum +
                Number(r.qty_per_portion ?? 0) *
                (costByIng.get(String(r.ingredient_id)) ?? 0),
              0
            )
        );
        return admin
          .from("products")
          .update({ cogs_estimate: est, updated_at: nowIso })
          .eq("id", pid)
          .eq("outlet_id", staff.outletId);
      })
    );
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/produk");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Bahan baku "${name}" berhasil diperbarui.`,
  };
}

const deleteIngredientSchema = z.object({
  id: z.string().uuid("ID bahan baku tidak valid."),
});

export async function deleteIngredientAction(
  input: z.infer<typeof deleteIngredientSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = deleteIngredientSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "ID bahan baku tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const { data: ing } = await admin
    .from("ingredients")
    .select("id, name")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!ing) {
    return { ok: false, message: "Bahan baku tidak ditemukan." };
  }

  const { data: linkedRecipes } = await admin
    .from("product_recipes")
    .select("id")
    .eq("outlet_id", staff.outletId)
    .eq("ingredient_id", parsed.data.id)
    .limit(1);

  if ((linkedRecipes ?? []).length > 0) {
    return {
      ok: false,
      message: `Bahan "${String(ing.name)}" masih dipakai di Resep Menu (BOM). Hapus dari resep terlebih dahulu sebelum menghapus bahan.`,
    };
  }

  const { error } = await admin
    .from("ingredients")
    .update({
      deleted_at: new Date().toISOString(),
      is_active: false,
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId);

  if (error) {
    return { ok: false, message: `Gagal menghapus bahan: ${error.message}` };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Bahan baku "${String(ing.name)}" berhasil diarsipkan (soft delete).`,
  };
}

const warehouseLocationSchema = z.enum([
  "Gudang Utama",
  "Dapur Utama",
  "Bar Minuman",
]);

const recordStockInSchema = z.object({
  ingredientId: z.string().uuid("Pilih bahan baku yang valid."),
  location: warehouseLocationSchema.default("Gudang Utama"),
  qty: z.number().positive("Jumlah stok masuk harus > 0."),
  unitCost: z.number().int().min(0, "Harga beli tidak boleh negatif.").optional(),
  fundingSource: z
    .enum(["belanja_tunai", "belanja_transfer", "penyesuaian"])
    .default("belanja_tunai"),
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
    .optional(),
  notes: z.string().trim().min(2, "Catatan stok masuk minimal 2 karakter.").max(200),
});

export async function recordManualStockInAction(
  input: z.infer<typeof recordStockInSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = recordStockInSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input stok masuk tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", parsed.data.ingredientId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .single();

  if (!ing) {
    return { ok: false, message: "Bahan baku tidak ditemukan." };
  }

  const effectiveUnitCost =
    parsed.data.unitCost !== undefined
      ? parsed.data.unitCost
      : Number(ing.unit_cost ?? 0);
  const deltaRes = applyLocationStockDelta({
    currentStock: Number(ing.current_stock ?? 0),
    storageStock: ing.storage_stock as IngredientStorageStock | null,
    location: parsed.data.location,
    qtyDelta: parsed.data.qty,
  });
  if (!deltaRes.ok) {
    return deltaRes;
  }

  const entryDate = parsed.data.entryDate ?? toWibDateString();
  const totalCost = roundRupiah(parsed.data.qty * effectiveUnitCost);
  const refNo = makeRefCode("STK-IN", entryDate);

  let journalId: string | null = null;
  if (totalCost > 0) {
    const creditAccount =
      parsed.data.fundingSource === "belanja_tunai"
        ? "Kas Tunai"
        : parsed.data.fundingSource === "belanja_transfer"
          ? "Bank / Transfer"
          : "Penyesuaian Persediaan";
    const { data: insertedJournal } = await admin
      .from("accounting_journals")
      .insert({
        outlet_id: staff.outletId,
        journal_no: makeRefCode("JV-STK", entryDate),
        entry_date: entryDate,
        description: `Stok Masuk ${ing.name} (+${parsed.data.qty} ${ing.unit} ke ${parsed.data.location}): ${parsed.data.notes}`,
        debit_account: "Persediaan Bahan Baku",
        credit_account: creditAccount,
        amount: totalCost,
        source_type: "stock_in",
        reference_id: refNo,
        created_by: staff.userId,
      })
      .select("id")
      .single();
    journalId = insertedJournal?.id ? String(insertedJournal.id) : null;
  }

  const { error: updErr } = await admin
    .from("ingredients")
    .update({
      current_stock: deltaRes.stockAfter,
      storage_stock: deltaRes.storageStock,
      unit_cost: effectiveUnitCost,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ing.id)
    .eq("outlet_id", staff.outletId);

  if (updErr) {
    return { ok: false, message: `Gagal update stok: ${updErr.message}` };
  }

  await admin.from("stock_movements").insert({
    outlet_id: staff.outletId,
    ingredient_id: ing.id,
    movement_type: "stock_in",
    qty_delta: Number(parsed.data.qty.toFixed(3)),
    stock_before: deltaRes.stockBefore,
    stock_after: deltaRes.stockAfter,
    unit_cost: effectiveUnitCost,
    total_cost: totalCost,
    location: parsed.data.location,
    journal_id: journalId,
    reference_type: parsed.data.fundingSource,
    reference_id: refNo,
    notes: `[${parsed.data.location}] ${parsed.data.notes}`,
    created_by: staff.userId,
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Stok Masuk ${ing.name} (+${parsed.data.qty} ${ing.unit} → ${parsed.data.location}) berhasil dicatat & sinkron.`,
  };
}

const recordStockOutSchema = z.object({
  ingredientId: z.string().uuid("Pilih bahan baku yang valid."),
  location: warehouseLocationSchema.default("Gudang Utama"),
  qty: z.number().positive("Jumlah stok keluar harus > 0."),
  reasonCategory: z
    .enum([
      "Pemakaian Dapur / Bar",
      "R&D / Tester",
      "Konsumsi Internal",
      "Penyesuaian Keluar",
    ])
    .default("Pemakaian Dapur / Bar"),
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
    .optional(),
  notes: z.string().trim().min(2, "Catatan stok keluar minimal 2 karakter.").max(200),
});

export async function recordManualStockOutAction(
  input: z.infer<typeof recordStockOutSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = recordStockOutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input stok keluar tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", parsed.data.ingredientId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .single();

  if (!ing) {
    return { ok: false, message: "Bahan baku tidak ditemukan." };
  }

  const deltaRes = applyLocationStockDelta({
    currentStock: Number(ing.current_stock ?? 0),
    storageStock: ing.storage_stock as IngredientStorageStock | null,
    location: parsed.data.location,
    qtyDelta: -parsed.data.qty,
  });
  if (!deltaRes.ok) {
    return deltaRes;
  }

  const entryDate = parsed.data.entryDate ?? toWibDateString();
  const unitCost = Number(ing.unit_cost ?? 0);
  const totalCost = roundRupiah(parsed.data.qty * unitCost);
  const refNo = makeRefCode("STK-OUT", entryDate);

  let journalId: string | null = null;
  if (totalCost > 0) {
    const { data: insertedJournal } = await admin
      .from("accounting_journals")
      .insert({
        outlet_id: staff.outletId,
        journal_no: makeRefCode("JV-STK", entryDate),
        entry_date: entryDate,
        description: `Stok Keluar ${ing.name} (-${parsed.data.qty} ${ing.unit} dari ${parsed.data.location}, ${parsed.data.reasonCategory}): ${parsed.data.notes}`,
        debit_account: `Beban Pemakaian (${parsed.data.reasonCategory})`,
        credit_account: "Persediaan Bahan Baku",
        amount: totalCost,
        source_type: "stock_out",
        reference_id: refNo,
        created_by: staff.userId,
      })
      .select("id")
      .single();
    journalId = insertedJournal?.id ? String(insertedJournal.id) : null;
  }

  const { error: updErr } = await admin
    .from("ingredients")
    .update({
      current_stock: deltaRes.stockAfter,
      storage_stock: deltaRes.storageStock,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ing.id)
    .eq("outlet_id", staff.outletId);

  if (updErr) {
    return { ok: false, message: `Gagal mengurangi stok: ${updErr.message}` };
  }

  await admin.from("stock_movements").insert({
    outlet_id: staff.outletId,
    ingredient_id: ing.id,
    movement_type: "stock_out",
    qty_delta: -Number(parsed.data.qty.toFixed(3)),
    stock_before: deltaRes.stockBefore,
    stock_after: deltaRes.stockAfter,
    unit_cost: unitCost,
    total_cost: totalCost,
    location: parsed.data.location,
    journal_id: journalId,
    reference_type: parsed.data.reasonCategory,
    reference_id: refNo,
    notes: `[${parsed.data.location}] (${parsed.data.reasonCategory}) ${parsed.data.notes}`,
    created_by: staff.userId,
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Stok Keluar ${ing.name} (-${parsed.data.qty} ${ing.unit} dari ${parsed.data.location}) tercatat & sinkron ke Keuangan.`,
  };
}

const updateManualMovementSchema = z.object({
  id: z.string().uuid("ID mutasi tidak valid."),
  location: warehouseLocationSchema,
  qty: z.number().positive("Jumlah harus > 0."),
  unitCost: z.number().int().min(0).optional(),
  notes: z.string().trim().min(2, "Catatan minimal 2 karakter.").max(200),
});

export async function updateManualStockMovementAction(
  input: z.infer<typeof updateManualMovementSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = updateManualMovementSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data pembaruan mutasi tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: mov } = await admin
    .from("stock_movements")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .maybeSingle();

  if (!mov) {
    return { ok: false, message: "Riwayat mutasi stok tidak ditemukan." };
  }
  if (mov.movement_type !== "stock_in" && mov.movement_type !== "stock_out") {
    return {
      ok: false,
      message: "Hanya mutasi manual Stok Masuk / Stok Keluar yang dapat diedit.",
    };
  }

  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", mov.ingredient_id)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!ing) {
    return { ok: false, message: "Bahan baku terkait tidak ditemukan." };
  }

  const oldLocation = ((mov.location as WarehouseLocation | null) ??
    "Gudang Utama") as WarehouseLocation;
  const oldDelta = Number(mov.qty_delta ?? 0);

  // 1. Batalkan efek mutasi lama
  const reverted = applyLocationStockDelta({
    currentStock: Number(ing.current_stock ?? 0),
    storageStock: ing.storage_stock as IngredientStorageStock | null,
    location: oldLocation,
    qtyDelta: -oldDelta,
    allowZeroFloorOnReversal: true,
  });
  if (!reverted.ok) {
    return reverted;
  }

  // 2. Terapkan efek mutasi baru
  const newDelta =
    mov.movement_type === "stock_in"
      ? Number(parsed.data.qty.toFixed(3))
      : -Number(parsed.data.qty.toFixed(3));
  const applied = applyLocationStockDelta({
    currentStock: reverted.stockAfter,
    storageStock: reverted.storageStock,
    location: parsed.data.location,
    qtyDelta: newDelta,
  });
  if (!applied.ok) {
    return applied;
  }

  const effectiveUnitCost =
    mov.movement_type === "stock_in" && parsed.data.unitCost !== undefined
      ? parsed.data.unitCost
      : Number(mov.unit_cost ?? ing.unit_cost ?? 0);
  const newTotalCost = roundRupiah(parsed.data.qty * effectiveUnitCost);

  await admin
    .from("ingredients")
    .update({
      current_stock: applied.stockAfter,
      storage_stock: applied.storageStock,
      ...(mov.movement_type === "stock_in"
        ? { unit_cost: effectiveUnitCost }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", ing.id)
    .eq("outlet_id", staff.outletId);

  await admin
    .from("stock_movements")
    .update({
      qty_delta: newDelta,
      stock_before: applied.stockBefore,
      stock_after: applied.stockAfter,
      unit_cost: effectiveUnitCost,
      total_cost: newTotalCost,
      location: parsed.data.location,
      notes: `[${parsed.data.location}] ${parsed.data.notes}`,
    })
    .eq("id", mov.id);

  if (mov.journal_id) {
    if (newTotalCost > 0) {
      await admin
        .from("accounting_journals")
        .update({
          amount: newTotalCost,
          description: `${mov.movement_type === "stock_in" ? "Stok Masuk" : "Stok Keluar"
            } ${ing.name} (${newDelta > 0 ? `+${newDelta}` : newDelta} ${ing.unit} • ${parsed.data.location}): ${parsed.data.notes}`,
        })
        .eq("id", mov.journal_id);
    } else {
      await admin.from("accounting_journals").delete().eq("id", mov.journal_id);
    }
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Mutasi ${ing.name} berhasil diperbarui & stok/keuangan tersinkron ulang.`,
  };
}

const deleteManualMovementSchema = z.object({
  id: z.string().uuid("ID mutasi tidak valid."),
});

export async function deleteManualStockMovementAction(
  input: z.infer<typeof deleteManualMovementSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = deleteManualMovementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "ID mutasi tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const { data: mov } = await admin
    .from("stock_movements")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .maybeSingle();

  if (!mov) {
    return { ok: false, message: "Riwayat mutasi stok tidak ditemukan." };
  }
  if (mov.movement_type !== "stock_in" && mov.movement_type !== "stock_out") {
    return {
      ok: false,
      message: "Hanya mutasi manual Stok Masuk / Stok Keluar yang dapat dihapus.",
    };
  }

  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", mov.ingredient_id)
    .eq("outlet_id", staff.outletId)
    .maybeSingle();

  if (ing) {
    const oldLocation = ((mov.location as WarehouseLocation | null) ??
      "Gudang Utama") as WarehouseLocation;
    const oldDelta = Number(mov.qty_delta ?? 0);
    const reverted = applyLocationStockDelta({
      currentStock: Number(ing.current_stock ?? 0),
      storageStock: ing.storage_stock as IngredientStorageStock | null,
      location: oldLocation,
      qtyDelta: -oldDelta,
      allowZeroFloorOnReversal: true,
    });
    if (reverted.ok) {
      await admin
        .from("ingredients")
        .update({
          current_stock: reverted.stockAfter,
          storage_stock: reverted.storageStock,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ing.id)
        .eq("outlet_id", staff.outletId);
    }
  }

  if (mov.journal_id) {
    await admin.from("accounting_journals").delete().eq("id", mov.journal_id);
  }
  await admin.from("stock_movements").delete().eq("id", mov.id);

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: "Mutasi manual & jurnal terkait berhasil dibatalkan.",
  };
}

const saveRecipeSchema = z.object({
  productId: z.string().uuid(),
  items: z.array(
    z.object({
      ingredientId: z.string().uuid(),
      qtyPerPortion: z.number().positive("Takaran resep harus > 0."),
    })
  ),
});

export async function saveProductRecipeAction(
  input: z.infer<typeof saveRecipeSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = saveRecipeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data resep tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { productId, items } = parsed.data;

  await admin
    .from("product_recipes")
    .delete()
    .eq("outlet_id", staff.outletId)
    .eq("product_id", productId);

  if (items.length > 0) {
    const rows = items.map((i) => ({
      outlet_id: staff.outletId,
      product_id: productId,
      ingredient_id: i.ingredientId,
      qty_per_portion: i.qtyPerPortion,
    }));
    const { error } = await admin.from("product_recipes").insert(rows);
    if (error) {
      return {
        ok: false,
        message: `Gagal menyimpan resep: ${error.message}`,
      };
    }
  }

  // Hitung ulang cogs_estimate produk
  const { data: ingRows } = await admin
    .from("ingredients")
    .select("id, unit_cost")
    .eq("outlet_id", staff.outletId);
  const costMap = new Map(
    (ingRows ?? []).map((r) => [r.id as string, Number(r.unit_cost)])
  );
  const cogsEstimate = roundRupiah(
    items.reduce(
      (sum, item) =>
        sum + item.qtyPerPortion * (costMap.get(item.ingredientId) ?? 0),
      0
    )
  );

  await admin
    .from("products")
    .update({
      cogs_estimate: cogsEstimate,
      updated_at: new Date().toISOString(),
    })
    .eq("id", productId)
    .eq("outlet_id", staff.outletId);

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/produk");
  return {
    ok: true,
    message: `Resep produk disimpan (Estimasi HPP: Rp ${cogsEstimate.toLocaleString("id-ID")}/porsi).`,
  };
}

/**
 * Dipanggil otomatis saat order berstatus PAID (baik dari Kasir Tunai, Verifikasi QRIS, maupun POS Manual).
 * 1. Memotong stok bahan baku sesuai resep (BOM).
 * 2. Mencatat kartu stok (stock_movements).
 * 3. Menghitung HPP aktual order (orders.cogs_amount).
 * 4. Mencatat 2 Jurnal Akuntansi Otomatis:
 *    - Kas & Bank (D) / Pendapatan Penjualan (K) sebesar total order
 *    - HPP Bahan Baku (D) / Persediaan Bahan Baku (K) sebesar HPP resep
 */
export async function recordOrderPaidInventoryAndAccounting(params: {
  outletId: string;
  orderId: string;
  orderNo: string;
  orderTotal: number;
  paymentMethod: "cash" | "qris" | "split";
  splitCashAmount?: number;
  splitQrisAmount?: number;
  actorUserId: string;
  isEntertain?: boolean;
  entertainReason?: string | null;
}): Promise<void> {
  const admin = createSupabaseAdminClient();

  const [
    { data: orderItems },
    { data: existingSaleMovements },
    { data: existingCogsJournals },
  ] = await Promise.all([
    admin
      .from("order_items")
      .select("id, product_id, product_name, qty, line_total")
      .eq("order_id", params.orderId),
    admin
      .from("stock_movements")
      .select("id")
      .eq("outlet_id", params.outletId)
      .eq("reference_type", "order")
      .eq("reference_id", params.orderNo)
      .limit(1),
    admin
      .from("accounting_journals")
      .select("id")
      .eq("outlet_id", params.outletId)
      .eq("source_type", "order_cogs")
      .eq("reference_id", params.orderNo)
      .limit(1),
  ]);

  if (!orderItems || orderItems.length === 0) return;

  const alreadyProcessedInventoryAndCogs =
    (existingSaleMovements?.length ?? 0) > 0 ||
    (existingCogsJournals?.length ?? 0) > 0;

  let totalOrderCogs = 0;
  const dirtyIngredientIds = new Set<string>();
  const linkedProductIngIds = new Set<string>();
  const stockMovementRows: Array<Record<string, unknown>> = [];
  const orderItemUpdates: Array<{
    id: string;
    cogsUnitSnapshot: number;
    cogsLineTotal: number;
  }> = [];
  let ingMap = new Map<
    string,
    {
      id: string;
      current_stock: number;
      unit_cost: number;
      storage_stock: IngredientStorageStock | null;
    }
  >();

  if (!alreadyProcessedInventoryAndCogs) {
    const productIds = [
      ...new Set(orderItems.map((i) => i.product_id as string)),
    ];

    const [{ data: recipes }, { data: productsMeta }] = await Promise.all([
      admin
        .from("product_recipes")
        .select("product_id, ingredient_id, qty_per_portion")
        .eq("outlet_id", params.outletId)
        .in("product_id", productIds),
      admin
        .from("products")
        .select("id, cogs_estimate, linked_ingredient_id")
        .eq("outlet_id", params.outletId)
        .in("id", productIds),
    ]);

    const typedRecipes = (recipes ?? []) as Array<{
      product_id: string;
      ingredient_id: string;
      qty_per_portion: number;
    }>;

    const productMetaMap = new Map(
      (productsMeta ?? []).map((p) => [
        String(p.id),
        {
          cogs_estimate: Math.max(0, roundRupiah(Number(p.cogs_estimate ?? 0))),
          linked_ingredient_id: p.linked_ingredient_id
            ? String(p.linked_ingredient_id)
            : null,
        },
      ])
    );

    const ingredientIds = [
      ...new Set([
        ...typedRecipes.map((r) => String(r.ingredient_id)),
        ...Array.from(productMetaMap.values())
          .map((p) => p.linked_ingredient_id)
          .filter((v): v is string => Boolean(v)),
      ]),
    ];

    const { data: ingredients } =
      ingredientIds.length > 0
        ? await admin
          .from("ingredients")
          .select("id, current_stock, unit_cost, storage_stock")
          .eq("outlet_id", params.outletId)
          .in("id", ingredientIds)
          .is("deleted_at", null)
        : { data: [] };

    ingMap = new Map(
      (ingredients ?? []).map((ing) => [
        ing.id as string,
        {
          id: String(ing.id),
          current_stock: Number(ing.current_stock ?? 0),
          unit_cost: Number(ing.unit_cost ?? 0),
          storage_stock: ing.storage_stock as IngredientStorageStock | null,
        },
      ])
    );
    const recipesByProduct = new Map<
      string,
      Array<{ ingredient_id: string; qty_per_portion: number }>
    >();
    for (const r of typedRecipes) {
      const list = recipesByProduct.get(r.product_id) ?? [];
      list.push({
        ingredient_id: String(r.ingredient_id),
        qty_per_portion: Number(r.qty_per_portion),
      });
      recipesByProduct.set(r.product_id, list);
    }

    for (const item of orderItems) {
      const productId = String(item.product_id);
      const prodRecipes = recipesByProduct.get(productId) ?? [];
      const prodMeta = productMetaMap.get(productId);
      let unitCogs = 0;

      if (prodRecipes.length > 0) {
        for (const r of prodRecipes) {
          const ing = ingMap.get(r.ingredient_id);
          if (!ing) continue;

          const qtyUsed = Number(
            (Number(r.qty_per_portion) * Number(item.qty)).toFixed(3)
          );
          const stockBefore = Number(ing.current_stock);
          const stockAfter = Math.max(0, Number((stockBefore - qtyUsed).toFixed(3)));
          const unitCost = Number(ing.unit_cost);
          const lineCost = roundRupiah(qtyUsed * unitCost);

          unitCogs += roundRupiah(Number(r.qty_per_portion) * unitCost);

          const currentStorage = ing.storage_stock ?? {
            gudang: stockBefore,
            dapur: 0,
            bar: 0,
          };
          const nextDapur = Math.max(
            0,
            Number(((currentStorage.dapur ?? 0) - qtyUsed).toFixed(3))
          );
          const nextGudang =
            (currentStorage.dapur ?? 0) >= qtyUsed
              ? currentStorage.gudang
              : Math.max(
                0,
                Number(
                  (
                    currentStorage.gudang -
                    (qtyUsed - (currentStorage.dapur ?? 0))
                  ).toFixed(3)
                )
              );

          ing.current_stock = stockAfter;
          ing.storage_stock = {
            ...currentStorage,
            gudang: nextGudang,
            dapur: nextDapur,
          };
          dirtyIngredientIds.add(ing.id);

          stockMovementRows.push({
            outlet_id: params.outletId,
            ingredient_id: ing.id,
            movement_type: "sale_deduct",
            qty_delta: -qtyUsed,
            stock_before: stockBefore,
            stock_after: stockAfter,
            unit_cost: unitCost,
            total_cost: lineCost,
            reference_type: "order",
            reference_id: params.orderNo,
            notes: `Auto-deduct penjualan ${item.qty}x ${item.product_name} (${params.orderNo})`,
            created_by: params.actorUserId,
          });
        }
      } else if (
        prodMeta?.linked_ingredient_id &&
        ingMap.has(prodMeta.linked_ingredient_id)
      ) {
        const linkedIng = ingMap.get(prodMeta.linked_ingredient_id)!;
        const qtyUsed = roundStockQty(Number(item.qty));
        const stockBefore = Number(linkedIng.current_stock);
        const stockAfter = Math.max(0, roundStockQty(stockBefore - qtyUsed));
        const ingUnitCost = Math.max(0, roundRupiah(Number(linkedIng.unit_cost)));
        unitCogs =
          ingUnitCost > 0
            ? ingUnitCost
            : prodMeta.cogs_estimate > 0
              ? prodMeta.cogs_estimate
              : 0;
        const lineCost = roundRupiah(qtyUsed * unitCogs);

        const currentStorage = linkedIng.storage_stock ?? {
          gudang: stockBefore,
          dapur: 0,
          bar: 0,
        };
        const nextDapur = Math.max(
          0,
          roundStockQty((currentStorage.dapur ?? 0) - qtyUsed)
        );
        const nextGudang =
          (currentStorage.dapur ?? 0) >= qtyUsed
            ? currentStorage.gudang
            : Math.max(
              0,
              roundStockQty(
                currentStorage.gudang - (qtyUsed - (currentStorage.dapur ?? 0))
              )
            );

        linkedIng.current_stock = stockAfter;
        linkedIng.storage_stock = {
          ...currentStorage,
          gudang: nextGudang,
          dapur: nextDapur,
        };
        dirtyIngredientIds.add(linkedIng.id);
        linkedProductIngIds.add(linkedIng.id);

        stockMovementRows.push({
          outlet_id: params.outletId,
          ingredient_id: linkedIng.id,
          movement_type: "sale_deduct",
          qty_delta: -qtyUsed,
          stock_before: stockBefore,
          stock_after: stockAfter,
          unit_cost: unitCogs,
          total_cost: lineCost,
          reference_type: "order",
          reference_id: params.orderNo,
          notes: `Auto-deduct penjualan langsung ${item.qty}x ${item.product_name} (${params.orderNo})`,
          created_by: params.actorUserId,
        });
      }

      if (unitCogs === 0 && prodMeta && prodMeta.cogs_estimate > 0) {
        unitCogs = prodMeta.cogs_estimate;
      }

      if (unitCogs === 0) {
        // Fallback estimasi HPP 32% hanya jika tidak ada resep, barang master terhubung, maupun modal manual
        unitCogs = roundRupiah(
          (Number(item.line_total) / Math.max(1, Number(item.qty))) * 0.32
        );
      }

      const lineCogs = roundRupiah(unitCogs * Number(item.qty));
      totalOrderCogs += lineCogs;

      orderItemUpdates.push({
        id: String(item.id),
        cogsUnitSnapshot: unitCogs,
        cogsLineTotal: lineCogs,
      });
    }
  }

  const nowIso = new Date().toISOString();
  const entryDateWib = toWibDateString();
  const cashAccount =
    params.paymentMethod === "qris" ? "Bank / Kas QRIS" : "Kas Tunai";

  const journalRows: Array<Record<string, unknown>> = params.isEntertain
    ? [
      {
        outlet_id: params.outletId,
        journal_no: makeRefCode("JV-ENT"),
        entry_date: entryDateWib,
        description: `Entertain Order #${params.orderNo}${params.entertainReason ? ` — ${params.entertainReason}` : ""}`,
        debit_account: "Catatan Entertain (Menu Gratis)",
        credit_account: "Nilai Jual Komplimen (Non-Kas)",
        amount: params.orderTotal,
        source_type: "manual",
        reference_id: params.orderNo,
        created_by: params.actorUserId,
      },
    ]
    : params.paymentMethod === "split" &&
      typeof params.splitCashAmount === "number" &&
      typeof params.splitQrisAmount === "number"
      ? [
        {
          outlet_id: params.outletId,
          journal_no: makeRefCode("JV-POS"),
          entry_date: entryDateWib,
          description: `Penjualan Order #${params.orderNo} (SPLIT TUNAI)`,
          debit_account: "Kas Tunai",
          credit_account: "Pendapatan Penjualan",
          amount: params.splitCashAmount,
          source_type: "order_paid",
          reference_id: params.orderNo,
          created_by: params.actorUserId,
        },
        {
          outlet_id: params.outletId,
          journal_no: makeRefCode("JV-POS"),
          entry_date: entryDateWib,
          description: `Penjualan Order #${params.orderNo} (SPLIT QRIS)`,
          debit_account: "Bank / Kas QRIS",
          credit_account: "Pendapatan Penjualan",
          amount: params.splitQrisAmount,
          source_type: "order_paid",
          reference_id: params.orderNo,
          created_by: params.actorUserId,
        },
      ]
      : [
        {
          outlet_id: params.outletId,
          journal_no: makeRefCode("JV-POS"),
          entry_date: entryDateWib,
          description: `Penjualan Order #${params.orderNo} (${params.paymentMethod.toUpperCase()})`,
          debit_account: cashAccount,
          credit_account: "Pendapatan Penjualan",
          amount: params.orderTotal,
          source_type: "order_paid",
          reference_id: params.orderNo,
          created_by: params.actorUserId,
        },
      ];

  if (totalOrderCogs > 0) {
    journalRows.push({
      outlet_id: params.outletId,
      journal_no: makeRefCode("JV-HPP"),
      entry_date: entryDateWib,
      description: `HPP Bahan Baku Order #${params.orderNo}`,
      debit_account: "HPP Bahan Baku",
      credit_account: "Persediaan Bahan Baku",
      amount: totalOrderCogs,
      source_type: "order_cogs",
      reference_id: params.orderNo,
      created_by: params.actorUserId,
    });
  }

  // Jalankan seluruh pembaruan stok, mutasi, COGS item, order, dan jurnal secara paralel/batch
  const writeTasks: PromiseLike<unknown>[] = [
    ...Array.from(dirtyIngredientIds).map((ingId) => {
      const ing = ingMap.get(ingId)!;
      return admin
        .from("ingredients")
        .update({
          current_stock: ing.current_stock,
          storage_stock: ing.storage_stock,
          updated_at: nowIso,
        })
        .eq("id", ingId);
    }),
    ...Array.from(linkedProductIngIds).map((ingId) => {
      const ing = ingMap.get(ingId)!;
      const roundedProdQty = Math.max(0, Math.round(ing.current_stock));
      return admin
        .from("products")
        .update({
          stock_qty: roundedProdQty,
          is_available: roundedProdQty > 0,
        })
        .eq("outlet_id", params.outletId)
        .eq("linked_ingredient_id", ingId)
        .is("deleted_at", null);
    }),
    ...orderItemUpdates.map((u) =>
      admin
        .from("order_items")
        .update({
          cogs_unit_snapshot: u.cogsUnitSnapshot,
          cogs_line_total: u.cogsLineTotal,
        })
        .eq("id", u.id)
    ),
    ...(alreadyProcessedInventoryAndCogs
      ? []
      : [
          admin
            .from("orders")
            .update({ cogs_amount: totalOrderCogs })
            .eq("id", params.orderId),
        ]),
    admin.from("accounting_journals").insert(journalRows),
  ];

  if (stockMovementRows.length > 0) {
    writeTasks.push(admin.from("stock_movements").insert(stockMovementRows));
  }

  await Promise.all(writeTasks);
}

/**
 * Dipanggil otomatis saat order berstatus PAID/READY/SERVED dibatalkan (refund).
 */
export async function recordOrderRefundInventoryAndAccounting(params: {
  outletId: string;
  orderId: string;
  orderNo: string;
  refundAmount: number;
  reason: string;
  actorUserId: string;
}): Promise<void> {
  if (params.refundAmount <= 0) return;
  const admin = createSupabaseAdminClient();

  await admin.from("accounting_journals").insert({
    outlet_id: params.outletId,
    journal_no: makeRefCode("JV-RFD"),
    entry_date: toWibDateString(),
    description: `Refund Order #${params.orderNo} — ${params.reason}`,
    debit_account: "Retur & Refund Penjualan",
    credit_account: "Kas & Bank",
    amount: params.refundAmount,
    source_type: "order_refund",
    reference_id: params.orderNo,
    created_by: params.actorUserId,
  });
}

/**
 * Mengembalikan stok bahan baku (BOM) dan mencatat jurnal retur saat
 * kasir/owner membatalkan sebagian item (per item) pada order berstatus PAID/READY/SERVED.
 */
export async function recordPartialVoidInventoryAndAccounting(params: {
  outletId: string;
  orderId: string;
  orderNo: string;
  voidedItems: ReadonlyArray<{
    productId: string;
    productName: string;
    qtyCancelled: number;
  }>;
  refundAmount: number;
  reason: string;
  actorUserId: string;
  isEntertain?: boolean;
}): Promise<void> {
  const admin = createSupabaseAdminClient();
  const productIds = [
    ...new Set(params.voidedItems.map((i) => i.productId).filter(Boolean)),
  ];

  if (productIds.length > 0) {
    const [{ data: recipes }, { data: productsMeta }] = await Promise.all([
      admin
        .from("product_recipes")
        .select("product_id, ingredient_id, qty_per_portion")
        .eq("outlet_id", params.outletId)
        .in("product_id", productIds),
      admin
        .from("products")
        .select("id, linked_ingredient_id")
        .eq("outlet_id", params.outletId)
        .in("id", productIds),
    ]);

    const typedRecipes = (recipes ?? []) as Array<{
      product_id: string;
      ingredient_id: string;
      qty_per_portion: number;
    }>;
    const linkedIngByProduct = new Map<string, string>();
    for (const p of productsMeta ?? []) {
      if (p.linked_ingredient_id) {
        linkedIngByProduct.set(String(p.id), String(p.linked_ingredient_id));
      }
    }

    const ingredientIds = [
      ...new Set([
        ...typedRecipes.map((r) => String(r.ingredient_id)),
        ...Array.from(linkedIngByProduct.values()),
      ]),
    ];

    if (ingredientIds.length > 0) {
      const { data: ingredients } = await admin
        .from("ingredients")
        .select("id, current_stock, unit_cost, storage_stock")
        .eq("outlet_id", params.outletId)
        .in("id", ingredientIds)
        .is("deleted_at", null);

      const ingMap = new Map(
        (ingredients ?? []).map((ing) => [
          String(ing.id),
          {
            id: String(ing.id),
            current_stock: Number(ing.current_stock ?? 0),
            unit_cost: Number(ing.unit_cost ?? 0),
            storage_stock: ing.storage_stock as IngredientStorageStock | null,
          },
        ])
      );

      const recipesByProduct = new Map<
        string,
        Array<{ ingredient_id: string; qty_per_portion: number }>
      >();
      for (const r of typedRecipes) {
        const list = recipesByProduct.get(String(r.product_id)) ?? [];
        list.push({
          ingredient_id: String(r.ingredient_id),
          qty_per_portion: Number(r.qty_per_portion),
        });
        recipesByProduct.set(String(r.product_id), list);
      }

      const dirtyIngredientIds = new Set<string>();
      const linkedProductIngIds = new Set<string>();
      const stockMovementRows: Array<Record<string, unknown>> = [];

      for (const item of params.voidedItems) {
        if (item.qtyCancelled <= 0) continue;
        const prodRecipes = recipesByProduct.get(item.productId) ?? [];
        if (prodRecipes.length > 0) {
          for (const r of prodRecipes) {
            const ing = ingMap.get(r.ingredient_id);
            if (!ing) continue;

            const qtyRestored = Number(
              (Number(r.qty_per_portion) * item.qtyCancelled).toFixed(3)
            );
            if (qtyRestored <= 0) continue;

            const stockBefore = Number(ing.current_stock);
            const stockAfter = Number((stockBefore + qtyRestored).toFixed(3));
            const unitCost = Number(ing.unit_cost);
            const lineCost = roundRupiah(qtyRestored * unitCost);

            const currentStorage = ing.storage_stock ?? {
              gudang: stockBefore,
              dapur: 0,
              bar: 0,
            };
            ing.current_stock = stockAfter;
            ing.storage_stock = {
              ...currentStorage,
              dapur: Number(((currentStorage.dapur ?? 0) + qtyRestored).toFixed(3)),
            };
            dirtyIngredientIds.add(ing.id);

            stockMovementRows.push({
              outlet_id: params.outletId,
              ingredient_id: ing.id,
              movement_type: "refund_restore",
              qty_delta: qtyRestored,
              stock_before: stockBefore,
              stock_after: stockAfter,
              unit_cost: unitCost,
              total_cost: lineCost,
              reference_type: "order",
              reference_id: params.orderNo,
              notes: `Retur stok batal per item ${item.qtyCancelled}x ${item.productName} (${params.orderNo})`,
              created_by: params.actorUserId,
            });
          }
        } else {
          const linkedIngId = linkedIngByProduct.get(item.productId);
          const linkedIng = linkedIngId ? ingMap.get(linkedIngId) : undefined;
          if (!linkedIng) continue;

          const qtyRestored = roundStockQty(item.qtyCancelled);
          if (qtyRestored <= 0) continue;

          const stockBefore = Number(linkedIng.current_stock);
          const stockAfter = roundStockQty(stockBefore + qtyRestored);
          const unitCost = Number(linkedIng.unit_cost);
          const lineCost = roundRupiah(qtyRestored * unitCost);

          const currentStorage = linkedIng.storage_stock ?? {
            gudang: stockBefore,
            dapur: 0,
            bar: 0,
          };
          linkedIng.current_stock = stockAfter;
          linkedIng.storage_stock = {
            ...currentStorage,
            dapur: roundStockQty((currentStorage.dapur ?? 0) + qtyRestored),
          };
          dirtyIngredientIds.add(linkedIng.id);
          linkedProductIngIds.add(linkedIng.id);

          stockMovementRows.push({
            outlet_id: params.outletId,
            ingredient_id: linkedIng.id,
            movement_type: "refund_restore",
            qty_delta: qtyRestored,
            stock_before: stockBefore,
            stock_after: stockAfter,
            unit_cost: unitCost,
            total_cost: lineCost,
            reference_type: "order",
            reference_id: params.orderNo,
            notes: `Retur stok barang langsung ${item.qtyCancelled}x ${item.productName} (${params.orderNo})`,
            created_by: params.actorUserId,
          });
        }
      }

      const nowIso = new Date().toISOString();
      const tasks: PromiseLike<unknown>[] = [
        ...Array.from(dirtyIngredientIds).map((ingId) => {
          const ing = ingMap.get(ingId)!;
          return admin
            .from("ingredients")
            .update({
              current_stock: ing.current_stock,
              storage_stock: ing.storage_stock,
              updated_at: nowIso,
            })
            .eq("id", ingId);
        }),
        ...Array.from(linkedProductIngIds).map((ingId) => {
          const ing = ingMap.get(ingId)!;
          const roundedProdQty = Math.max(0, Math.round(ing.current_stock));
          return admin
            .from("products")
            .update({
              stock_qty: roundedProdQty,
              is_available: roundedProdQty > 0,
            })
            .eq("outlet_id", params.outletId)
            .eq("linked_ingredient_id", ingId)
            .is("deleted_at", null);
        }),
      ];
      if (stockMovementRows.length > 0) {
        tasks.push(admin.from("stock_movements").insert(stockMovementRows));
      }
      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    }
  }

  if (!params.isEntertain && params.refundAmount > 0) {
    await admin.from("accounting_journals").insert({
      outlet_id: params.outletId,
      journal_no: makeRefCode("JV-RFD"),
      entry_date: toWibDateString(),
      description: `Refund Batal Per Item Order #${params.orderNo} — ${params.reason}`,
      debit_account: "Retur & Refund Penjualan",
      credit_account: "Kas & Bank",
      amount: params.refundAmount,
      source_type: "order_refund",
      reference_id: params.orderNo,
      created_by: params.actorUserId,
    });
  }
}

// ============================================================================
// 2. STOCK OPNAME — BLIND COUNT MODE & APPROVAL OWNER
// ============================================================================

export interface StockOpnamePageData {
  outletId: string;
  ingredients: Array<{
    id: string;
    name: string;
    category: string;
    unit: string;
    system_stock: number;
    unit_cost: number;
    storage_stock: IngredientStorageStock;
    is_synced: boolean;
  }>;
  unsyncedCount: number;
  opnames: StockOpnameRow[];
  currentRole: string;
}

export async function getStockOpnamePageDataForStaff(
  staff: Pick<AuthenticatedStaff, "outletId" | "role"> &
    Partial<Pick<AuthenticatedStaff, "selectedOutletId">>
): Promise<StockOpnamePageData> {
  const admin = createSupabaseAdminClient();
  const targetOutletId =
    resolveWritableOutletId({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId ?? null,
    }) ?? staff.outletId;

  const [ingRes, opnRes] = await Promise.all([
    admin
      .from("ingredients")
      .select("id, name, category, unit, current_stock, unit_cost, storage_stock")
      .eq("outlet_id", targetOutletId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("stock_opnames")
      .select("*")
      .eq("outlet_id", targetOutletId)
      .order("created_at", { ascending: false })
      .limit(150),
  ]);

  const ingredients = (ingRes.data ?? []).map((r) => {
    const sysStock = Number(r.current_stock);
    const storageStock = normalizeStorageStock(
      r.storage_stock as IngredientStorageStock | null,
      sysStock
    );
    const check = computeStorageStockDiscrepancy(sysStock, storageStock);
    return {
      id: r.id as string,
      name: r.name as string,
      category: r.category as string,
      unit: r.unit as string,
      system_stock: sysStock,
      unit_cost: Number(r.unit_cost),
      storage_stock: storageStock,
      is_synced: check.isSynced,
    };
  });

  return {
    outletId: targetOutletId,
    ingredients,
    unsyncedCount: ingredients.filter((i) => !i.is_synced).length,
    opnames: ((opnRes.data ?? []) as StockOpnameRow[]).map((opn) => ({
      ...opn,
      opname_phase: opn.opname_phase ?? "general",
    })),
    currentRole: staff.role,
  };
}

export async function getStockOpnamePageData(): Promise<StockOpnamePageData> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory_opname"
  );
  return getStockOpnamePageDataForStaff(staff);
}

const submitOpnameSchema = z.object({
  opnamePhase: z.enum(["opening", "closing", "general"]).optional(),
  counts: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        physicalQty: z.number().min(0, "Qty fisik tidak boleh negatif."),
        gudangQty: z.number().min(0).optional(),
        dapurQty: z.number().min(0).optional(),
        barQty: z.number().min(0).optional(),
      })
    )
    .min(1, "Minimal 1 bahan baku harus dihitung."),
  notes: z.string().trim().max(300).optional(),
  photoEvidenceNote: z.string().trim().max(200).optional(),
  digitalSignature: z.string().trim().min(2, "Tanda tangan digital (nama terang) wajib diisi."),
  autoApprove: z.boolean().optional(),
});

async function applyApprovedOpnameToIngredients(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  outletId: string;
  userId: string;
  opnameNo: string;
  items: ReadonlyArray<StockOpnameItemJson>;
  totalVarianceAmount: number;
}): Promise<number> {
  const { admin, outletId, userId, opnameNo, items, totalVarianceAmount } = params;
  const ingIds = items.map((i) => i.ingredient_id);
  const { data: currentIngs } = await admin
    .from("ingredients")
    .select("id, current_stock, storage_stock")
    .eq("outlet_id", outletId)
    .in("id", ingIds);

  const storageByIngId = new Map<string, IngredientStorageStock>();
  for (const row of currentIngs ?? []) {
    storageByIngId.set(
      String(row.id),
      normalizeStorageStock(
        row.storage_stock as IngredientStorageStock | null,
        Number(row.current_stock ?? 0)
      )
    );
  }

  let updatedCount = 0;
  for (const item of items) {
    const existingStorage = storageByIngId.get(item.ingredient_id);
    const nextStorage = reconcileStorageStockWithPhysicalTotal({
      currentStorage: existingStorage,
      physicalTotal: item.physical_qty,
      explicitBreakdown: item.storage_breakdown,
    });
    const discrepancy = computeStorageStockDiscrepancy(
      item.physical_qty,
      existingStorage
    );
    const hasQtyVariance = Math.abs(item.variance_qty) >= 0.001;

    if (!hasQtyVariance && discrepancy.isSynced) {
      continue;
    }

    await admin
      .from("ingredients")
      .update({
        current_stock: item.physical_qty,
        storage_stock: nextStorage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.ingredient_id)
      .eq("outlet_id", outletId);
    updatedCount += 1;

    if (hasQtyVariance) {
      await admin.from("stock_movements").insert({
        outlet_id: outletId,
        ingredient_id: item.ingredient_id,
        movement_type: "opname_adjustment",
        qty_delta: item.variance_qty,
        stock_before: item.system_qty,
        stock_after: item.physical_qty,
        unit_cost: item.unit_cost,
        total_cost: Math.abs(item.variance_amount),
        reference_type: "stock_opname",
        reference_id: opnameNo,
        notes: `Penyesuaian Stock Opname ${opnameNo} (G:${nextStorage.gudang} | D:${nextStorage.dapur} | B:${nextStorage.bar})`,
        created_by: userId,
      });
    }

    try {
      const roundedProdQty = Math.max(0, Math.round(item.physical_qty));
      await admin
        .from("products")
        .update({
          stock_qty: roundedProdQty,
          is_available: roundedProdQty > 0,
        })
        .eq("outlet_id", outletId)
        .eq("linked_ingredient_id", item.ingredient_id)
        .is("deleted_at", null);
    } catch {
      // Abaikan jika kolom linked_ingredient_id belum dimigrasi
    }
  }

  if (totalVarianceAmount !== 0) {
    await admin.from("accounting_journals").insert({
      outlet_id: outletId,
      journal_no: makeRefCode("JV-OPN"),
      entry_date: toWibDateString(),
      description: `Penyesuaian Selisih Stock Opname (${opnameNo})`,
      debit_account:
        totalVarianceAmount < 0
          ? "Beban Selisih Opname"
          : "Persediaan Bahan Baku",
      credit_account:
        totalVarianceAmount < 0
          ? "Persediaan Bahan Baku"
          : "Pendapatan Selisih Opname",
      amount: Math.abs(totalVarianceAmount),
      source_type: "opname",
      reference_id: opnameNo,
      created_by: userId,
    });
  }

  return updatedCount;
}

export async function submitBlindStockOpnameForStaff(
  staff: Pick<AuthenticatedStaff, "userId" | "outletId" | "role" | "fullName"> &
    Partial<Pick<AuthenticatedStaff, "selectedOutletId">>,
  input: z.infer<typeof submitOpnameSchema>
): Promise<ActionResult & { opnameId?: string; opnameNo?: string }> {
  const parsed = submitOpnameSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data opname tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const targetOutletId =
    resolveWritableOutletId({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId ?? null,
    }) ?? staff.outletId;

  const { data: ingRows } = await admin
    .from("ingredients")
    .select("*")
    .eq("outlet_id", targetOutletId)
    .is("deleted_at", null);

  const ingMap = new Map(
    (ingRows ?? []).map((r) => [r.id as string, r as IngredientRow])
  );

  const itemsJson: StockOpnameItemJson[] = [];
  let totalVarianceAmount = 0;

  for (const c of parsed.data.counts) {
    const ing = ingMap.get(c.ingredientId);
    if (!ing) continue;
    const systemQty = Number(ing.current_stock);
    const hasExplicitLocations =
      typeof c.gudangQty === "number" ||
      typeof c.dapurQty === "number" ||
      typeof c.barQty === "number";
    const physicalQty = hasExplicitLocations
      ? Number(
        (
          (c.gudangQty ?? 0) +
          (c.dapurQty ?? 0) +
          (c.barQty ?? 0)
        ).toFixed(3)
      )
      : Number(c.physicalQty.toFixed(3));

    const varianceQty = Number((physicalQty - systemQty).toFixed(3));
    const unitCost = Number(ing.unit_cost);
    const varianceAmount = roundRupiah(varianceQty * unitCost);
    totalVarianceAmount += varianceAmount;

    const currentStorage = normalizeStorageStock(ing.storage_stock, systemQty);
    const nextStorage = reconcileStorageStockWithPhysicalTotal({
      currentStorage,
      physicalTotal: physicalQty,
      explicitBreakdown: hasExplicitLocations
        ? {
          gudang: c.gudangQty ?? 0,
          dapur: c.dapurQty ?? 0,
          bar: c.barQty ?? 0,
        }
        : undefined,
    });

    itemsJson.push({
      ingredient_id: ing.id,
      ingredient_name: ing.name,
      unit: ing.unit,
      system_qty: systemQty,
      physical_qty: physicalQty,
      variance_qty: varianceQty,
      unit_cost: unitCost,
      variance_amount: varianceAmount,
      system_storage_stock: currentStorage,
      storage_breakdown: nextStorage,
    });
  }

  const shouldAutoApprove =
    Boolean(parsed.data.autoApprove) && staff.role === "owner";

  const opnamePhase: StockOpnamePhase = parsed.data.opnamePhase ?? "general";
  const opnamePrefix =
    opnamePhase === "opening"
      ? "OPN-AWL"
      : opnamePhase === "closing"
        ? "OPN-AKH"
        : "OPN";
  const opnameNo = makeRefCode(opnamePrefix);
  const nowIso = new Date().toISOString();
  const { data: insertedRow, error } = await admin
    .from("stock_opnames")
    .insert({
      outlet_id: targetOutletId,
      opname_no: opnameNo,
      opname_date: nowIso.slice(0, 10),
      opname_phase: opnamePhase,
      status: shouldAutoApprove ? "approved" : "waiting_approval",
      items_json: itemsJson,
      total_variance_amount: totalVarianceAmount,
      notes: parsed.data.notes ?? null,
      photo_evidence_note: parsed.data.photoEvidenceNote ?? "Foto bukti opname terlampir",
      digital_signature: parsed.data.digitalSignature,
      submitted_by_name: staff.fullName,
      created_by: staff.userId,
      ...(shouldAutoApprove
        ? { approved_by: staff.userId, approved_at: nowIso }
        : {}),
    })
    .select("id")
    .single();

  if (error) {
    return {
      ok: false,
      message: `Gagal mengirim hasil opname: ${error.message}`,
    };
  }

  if (shouldAutoApprove) {
    await applyApprovedOpnameToIngredients({
      admin,
      outletId: targetOutletId,
      userId: staff.userId,
      opnameNo,
      items: itemsJson,
      totalVarianceAmount,
    });
  }

  revalidatePath("/dashboard/opname");
  revalidatePath("/dashboard/inventory/min-stok");
  revalidatePath("/dashboard/request-barang");
  revalidatePath("/dashboard/stok-menu");
  revalidatePath("/dashboard/keuangan");
  return {
    ok: true,
    opnameId: insertedRow ? String(insertedRow.id) : undefined,
    opnameNo,
    message: shouldAutoApprove
      ? `Stock Opname ${opnameNo} disubmit & stok bahan baku (Total + Gudang/Dapur/Bar) langsung disinkronkan!`
      : `Stock Opname ${opnameNo} berhasil disubmit dan menunggu approval Owner.`,
  };
}

export async function submitBlindStockOpnameAction(
  input: z.infer<typeof submitOpnameSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory_opname"
  );
  return submitBlindStockOpnameForStaff(staff, input);
}

export async function reviewStockOpnameForStaff(
  staff: Pick<AuthenticatedStaff, "userId" | "outletId" | "role"> &
    Partial<Pick<AuthenticatedStaff, "selectedOutletId">>,
  input: {
    opnameId: string;
    decision: "approved" | "rejected";
  }
): Promise<ActionResult> {
  if (staff.role !== "owner") {
    return {
      ok: false,
      message: "Hanya Owner yang dapat menyetujui atau menolak Stock Opname.",
    };
  }
  const admin = createSupabaseAdminClient();
  const targetOutletId =
    resolveWritableOutletId({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId ?? null,
    }) ?? staff.outletId;

  const { data: opname, error: fetchErr } = await admin
    .from("stock_opnames")
    .select("*")
    .eq("id", input.opnameId)
    .eq("outlet_id", targetOutletId)
    .single();

  if (fetchErr || !opname) {
    return { ok: false, message: "Dokumen Stock Opname tidak ditemukan." };
  }

  if (opname.status !== "waiting_approval") {
    return { ok: false, message: "Stock Opname ini sudah diproses sebelumnya." };
  }

  if (input.decision === "rejected") {
    await admin
      .from("stock_opnames")
      .update({
        status: "rejected",
        approved_by: staff.userId,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", opname.id);

    revalidatePath("/dashboard/opname");
    return {
      ok: true,
      message: `Stock Opname ${opname.opname_no} ditolak.`,
    };
  }

  const items = (opname.items_json ?? []) as StockOpnameItemJson[];
  const netVariance = Number(opname.total_variance_amount);
  await applyApprovedOpnameToIngredients({
    admin,
    outletId: targetOutletId,
    userId: staff.userId,
    opnameNo: String(opname.opname_no),
    items,
    totalVarianceAmount: netVariance,
  });

  await admin
    .from("stock_opnames")
    .update({
      status: "approved",
      approved_by: staff.userId,
      approved_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", opname.id);

  revalidatePath("/dashboard/opname");
  revalidatePath("/dashboard/inventory/min-stok");
  revalidatePath("/dashboard/request-barang");
  revalidatePath("/dashboard/stok-menu");
  revalidatePath("/dashboard/keuangan");
  return {
    ok: true,
    message: `Stock Opname ${opname.opname_no} di-approve! Stok total, rincian Gudang/Dapur/Bar, Stok Menu & jurnal akuntansi telah disinkronkan otomatis.`,
  };
}

export async function approveOrRejectStockOpnameAction(input: {
  opnameId: string;
  decision: "approved" | "rejected";
}): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner"]);
  return reviewStockOpnameForStaff(staff, input);
}

/**
 * Menyelaraskan selisih antara `current_stock` dengan `storage_stock` (Gudang + Dapur + Bar)
 * pada seluruh bahan baku outlet aktif.
 */
export async function syncIngredientStorageStockAction(rawInput?: {
  mode?: "total_to_location" | "location_to_total";
}): Promise<ActionResult> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory_opname"
  );
  const admin = createSupabaseAdminClient();
  const mode = rawInput?.mode ?? "total_to_location";
  const targetOutletId =
    resolveWritableOutletId({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId ?? null,
    }) ?? staff.outletId;

  const { data: ingRows, error } = await admin
    .from("ingredients")
    .select("id, name, unit_cost, current_stock, storage_stock")
    .eq("outlet_id", targetOutletId)
    .is("deleted_at", null);

  if (error) {
    return {
      ok: false,
      message: `Gagal memuat bahan baku untuk sinkronisasi: ${error.message}`,
    };
  }

  let syncedCount = 0;
  const nowIso = new Date().toISOString();
  const refNo = makeRefCode("SYNC");

  for (const row of ingRows ?? []) {
    const curStock = Number(row.current_stock ?? 0);
    const storage = normalizeStorageStock(
      row.storage_stock as IngredientStorageStock | null,
      curStock
    );
    const check = computeStorageStockDiscrepancy(curStock, storage);
    if (check.isSynced) continue;

    if (mode === "location_to_total") {
      const nextTotal = sumStorageStock(storage);
      const delta = Number((nextTotal - curStock).toFixed(3));
      const unitCost = Number(row.unit_cost ?? 0);

      await admin
        .from("ingredients")
        .update({
          current_stock: nextTotal,
          storage_stock: storage,
          updated_at: nowIso,
        })
        .eq("id", row.id)
        .eq("outlet_id", staff.outletId);

      if (Math.abs(delta) >= 0.001) {
        await admin.from("stock_movements").insert({
          outlet_id: staff.outletId,
          ingredient_id: row.id,
          movement_type: "manual_adjustment",
          qty_delta: delta,
          stock_before: curStock,
          stock_after: nextTotal,
          unit_cost: unitCost,
          total_cost: roundRupiah(Math.abs(delta) * unitCost),
          reference_type: "stock_sync",
          reference_id: refNo,
          notes: `Sinkronisasi Total Stok = G+D+B (${nextTotal})`,
          created_by: staff.userId,
        });
      }
    } else {
      const nextStorage = reconcileStorageStockWithPhysicalTotal({
        currentStorage: storage,
        physicalTotal: curStock,
      });

      await admin
        .from("ingredients")
        .update({
          storage_stock: nextStorage,
          updated_at: nowIso,
        })
        .eq("id", row.id)
        .eq("outlet_id", staff.outletId);
    }

    syncedCount += 1;
  }

  revalidatePath("/dashboard/opname");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/stok-menu");
  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message:
      syncedCount === 0
        ? "Semua bahan baku sudah sinkron antara Stok Total dan Gudang/Dapur/Bar."
        : `Berhasil menyinkronkan ${syncedCount} bahan baku antara Stok Total & rincian Gudang/Dapur/Bar.`,
  };
}

// ============================================================================
// 3. WASTE & SPOILAGE TRACKING
// ============================================================================

export interface WastePageData {
  activeOutletId: string;
  activeOutletName: string;
  canSelectOutlet: boolean;
  outlets: Array<{ id: string; name: string }>;
  ingredients: IngredientRow[];
  wasteLogs: WasteLogRow[];
  totalRevenueMonth: number;
}

export async function getWastePageDataForStaff(
  staff: Pick<AuthenticatedStaff, "outletId"> &
    Partial<Pick<AuthenticatedStaff, "role" | "selectedOutletId">>
): Promise<WastePageData> {
  const admin = createSupabaseAdminClient();
  const resolvedOutletId =
    (staff.role
      ? resolveWritableOutletId({
        role: staff.role,
        assignedOutletId: staff.outletId,
        selectedOutletId: staff.selectedOutletId ?? null,
      })
      : staff.outletId) ?? staff.outletId;

  const isOwner = staff.role === "owner";
  const [outletsRes, ingRes, wasteRes, journalsRes] = await Promise.all([
    isOwner
      ? admin
        .from("outlets")
        .select("id, name")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
      : admin
        .from("outlets")
        .select("id, name")
        .eq("id", resolvedOutletId)
        .is("deleted_at", null),
    admin
      .from("ingredients")
      .select("*")
      .eq("outlet_id", resolvedOutletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("waste_logs")
      .select("*")
      .eq("outlet_id", resolvedOutletId)
      .order("waste_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("accounting_journals")
      .select("amount")
      .eq("outlet_id", resolvedOutletId)
      .eq("source_type", "order_paid"),
  ]);

  const outlets = (outletsRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const activeOutletName =
    outlets.find((o) => o.id === resolvedOutletId)?.name ?? "Outlet Aktif";

  const totalRevenueMonth = (journalsRes.data ?? []).reduce(
    (sum, r) => sum + Number(r.amount),
    0
  );

  return {
    activeOutletId: resolvedOutletId,
    activeOutletName,
    canSelectOutlet: isOwner && outlets.length > 1,
    outlets,
    ingredients: (
      (ingRes.data ?? []) as Array<Record<string, unknown>>
    ).map(normalizeIngredientRow),
    wasteLogs: ((wasteRes.data ?? []) as WasteLogRow[]).map((w) => ({
      ...w,
      qty: Number(w.qty),
      cost_amount: Number(w.cost_amount),
    })),
    totalRevenueMonth: Math.max(totalRevenueMonth, 3850000),
  };
}

export async function getWastePageData(): Promise<WastePageData> {
  const staff = await requireStaffRole(["owner", "warehouse"], "opname_waste");
  return getWastePageDataForStaff(staff);
}

const recordWasteSchema = z.object({
  ingredientId: z.string().uuid(),
  outletId: z.string().uuid().optional(),
  location: warehouseLocationSchema.default("Gudang Utama"),
  qty: z.number().positive("Kuantitas waste harus > 0."),
  reason: z.enum(["Busuk", "Expired", "Tumpah", "Rusak Produksi", "Lainnya"]),
  notes: z.string().trim().max(200).optional(),
});

export async function recordWasteForStaff(
  staff: Pick<AuthenticatedStaff, "userId" | "outletId" | "fullName"> &
    Partial<Pick<AuthenticatedStaff, "role" | "selectedOutletId">>,
  input: z.input<typeof recordWasteSchema>
): Promise<ActionResult> {
  const parsed = recordWasteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input waste tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const writableOutletId =
    (staff.role
      ? resolveWritableOutletId({
        role: staff.role,
        assignedOutletId: staff.outletId,
        selectedOutletId: staff.selectedOutletId ?? null,
      })
      : staff.outletId) ?? staff.outletId;
  const targetOutletId =
    parsed.data.outletId && staff.role === "owner"
      ? parsed.data.outletId
      : writableOutletId;

  const [{ data: ing }, { data: outletRow }] = await Promise.all([
    admin
      .from("ingredients")
      .select("*")
      .eq("id", parsed.data.ingredientId)
      .eq("outlet_id", targetOutletId)
      .single(),
    admin
      .from("outlets")
      .select("id, name")
      .eq("id", targetOutletId)
      .maybeSingle(),
  ]);

  if (!ing) {
    return {
      ok: false,
      message: "Bahan baku tidak ditemukan di outlet yang dipilih.",
    };
  }

  const outletName = String(outletRow?.name ?? "Outlet Aktif");
  const qty = Number(parsed.data.qty.toFixed(3));
  const deltaRes = applyLocationStockDelta({
    currentStock: Number(ing.current_stock),
    storageStock: ing.storage_stock as IngredientStorageStock | null,
    location: parsed.data.location,
    qtyDelta: -qty,
    allowZeroFloorOnReversal: true,
  });
  const stockBefore = Number(ing.current_stock);
  const stockAfter = deltaRes.ok
    ? deltaRes.stockAfter
    : Math.max(0, Number((stockBefore - qty).toFixed(3)));

  let effectiveUnitCost =
    Number(ing.unit_cost) > 0
      ? Number(ing.unit_cost)
      : Number(ing.purchase_price ?? 0);
  if (effectiveUnitCost <= 0) {
    const { data: mapRow } = await admin
      .from("central_outlet_item_mappings")
      .select("central_ingredient_id")
      .eq("outlet_id", targetOutletId)
      .eq("outlet_ingredient_id", ing.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (mapRow?.central_ingredient_id) {
      const { data: cRow } = await admin
        .from("central_ingredients")
        .select("unit_cost, purchase_price")
        .eq("id", mapRow.central_ingredient_id)
        .maybeSingle();
      if (cRow) {
        effectiveUnitCost =
          Number(cRow.unit_cost ?? 0) > 0
            ? Number(cRow.unit_cost)
            : Number(cRow.purchase_price ?? 0);
      }
    }
  }

  const costAmount = roundRupiah(qty * effectiveUnitCost);
  const wibDate = toWibDateString();

  const { error: wErr } = await admin.from("waste_logs").insert({
    outlet_id: targetOutletId,
    waste_date: wibDate,
    ingredient_id: ing.id,
    ingredient_name_snapshot: ing.name,
    qty,
    unit: ing.unit,
    reason: parsed.data.reason,
    cost_amount: costAmount,
    recorded_by_name: staff.fullName,
    created_by: staff.userId,
    notes: `[Outlet: ${outletName}] ${parsed.data.notes ?? ""}`.trim(),
  });

  if (wErr) {
    return { ok: false, message: `Gagal mencatat waste: ${wErr.message}` };
  }

  await admin
    .from("ingredients")
    .update({
      current_stock: stockAfter,
      ...(deltaRes.ok ? { storage_stock: deltaRes.storageStock } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", ing.id);

  await admin.from("stock_movements").insert({
    outlet_id: targetOutletId,
    ingredient_id: ing.id,
    movement_type: "waste",
    qty_delta: -qty,
    stock_before: stockBefore,
    stock_after: stockAfter,
    unit_cost: effectiveUnitCost,
    total_cost: costAmount,
    location: parsed.data.location,
    reference_type: "waste",
    reference_id: parsed.data.reason,
    notes: `[Outlet: ${outletName}] Waste (${parsed.data.reason}): ${parsed.data.notes ?? ""}`,
    created_by: staff.userId,
    created_by_name: staff.fullName,
  });

  await admin.from("accounting_journals").insert({
    outlet_id: targetOutletId,
    journal_no: makeRefCode("JV-WST", wibDate),
    entry_date: wibDate,
    description: `Waste Bahan Baku (Outlet: ${outletName}): ${ing.name} (${qty} ${ing.unit} - ${parsed.data.reason})`,
    debit_account: "Beban Waste & Spoilage",
    credit_account: "Persediaan Bahan Baku",
    amount: costAmount,
    source_type: "waste",
    reference_id: ing.name,
    created_by: staff.userId,
  });

  revalidatePath("/dashboard/waste");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/kartu-stok");
  revalidatePath("/dashboard/inventory/min-stok");
  revalidatePath("/dashboard/request-barang");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Waste ${ing.name} (${qty} ${ing.unit}) di ${outletName} tercatat. Stok berkurang & Kerugian Beban Waste Rp ${costAmount.toLocaleString("id-ID")} otomatis masuk Laporan Laba Rugi.`,
  };
}

export async function recordWasteAction(
  input: z.input<typeof recordWasteSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"], "opname_waste");
  return recordWasteForStaff(staff, input);
}

// ============================================================================
// 4. SUPPLIER & PURCHASE ORDER (PO)
// ============================================================================

export interface SupplierPageData {
  categories: InventoryCategoryRow[];
  suppliers: SupplierRow[];
  purchaseOrders: PurchaseOrderRow[];
  ingredients: IngredientRow[];
  currentRole: UserRole;
  todayWib: string;
}

export async function getSupplierPageData(): Promise<SupplierPageData> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const admin = createSupabaseAdminClient();

  const [supRes, poRes, ingRes] = await Promise.all([
    admin
      .from("suppliers")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("purchase_orders")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("ingredients")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
  ]);

  const suppliers: SupplierRow[] = (supRes.data ?? []).map((row) => {
    const r = row as SupplierRow & {
      payment_type?: string | null;
      default_tempo_days?: number | null;
    };
    const rawTerm = String(r.payment_term ?? "Tunai");
    const derivedType =
      typeof r.payment_type === "string" && r.payment_type.trim().length > 0
        ? r.payment_type.trim()
        : rawTerm.toLowerCase().includes("hari")
          ? "Tempo"
          : rawTerm;
    const derivedDays =
      typeof r.default_tempo_days === "number"
        ? Number(r.default_tempo_days)
        : rawTerm === "7 Hari"
          ? 7
          : rawTerm === "14 Hari"
            ? 14
            : rawTerm === "30 Hari"
              ? 30
              : 0;
    return {
      ...r,
      payment_type: derivedType,
      default_tempo_days: derivedDays,
      payable_balance: Number(r.payable_balance ?? 0),
    };
  });

  const categories = await fetchInventoryCategoriesForOutlet({
    admin,
    outletId: staff.outletId,
    scope: "supplier",
    fallbackNames: suppliers.map((s) => s.category),
  });

  const purchaseOrders: PurchaseOrderRow[] = (poRes.data ?? []).map((row) => {
    const p = row as PurchaseOrderRow & {
      payment_type?: string | null;
      due_date?: string | null;
    };
    return {
      ...p,
      payment_type:
        typeof p.payment_type === "string" && p.payment_type.trim().length > 0
          ? p.payment_type.trim()
          : "Tunai",
      due_date: p.due_date ?? null,
    };
  });

  return {
    categories,
    suppliers,
    purchaseOrders,
    ingredients: (ingRes.data ?? []).map((r) => ({
      ...(r as IngredientRow),
      current_stock: Number(r.current_stock),
      min_stock: Number(r.min_stock),
      unit_cost: Number(r.unit_cost),
    })),
    currentRole: staff.role,
    todayWib: toWibDateString(),
  };
}

const supplierPayloadSchema = z.object({
  name: z.string().trim().min(2, "Nama supplier minimal 2 karakter.").max(100),
  category: z.string().trim().min(2, "Kategori minimal 2 karakter.").max(60),
  contact: z.string().trim().min(4, "Kontak minimal 4 karakter.").max(50),
  address: z.string().trim().min(3, "Alamat minimal 3 karakter.").max(150),
  paymentType: z
    .string()
    .trim()
    .min(2, "Jenis pembayaran minimal 2 karakter.")
    .max(40, "Jenis pembayaran maksimal 40 karakter."),
  defaultTempoDays: z.number().int().min(0).max(365).default(0),
  rating: z.number().int().min(1).max(5).default(5),
});

export async function createSupplierAction(
  input: z.input<typeof supplierPayloadSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = supplierPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input supplier tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const tempoDays = isImmediateSettlementPaymentType(parsed.data.paymentType)
    ? 0
    : parsed.data.defaultTempoDays;
  const paymentTermLabel = formatSupplierPaymentTermLabel(
    parsed.data.paymentType,
    tempoDays
  );

  const { error } = await admin.from("suppliers").insert({
    outlet_id: staff.outletId,
    name: parsed.data.name,
    category: parsed.data.category,
    contact: parsed.data.contact,
    address: parsed.data.address,
    payment_term: paymentTermLabel,
    payment_type: parsed.data.paymentType,
    default_tempo_days: tempoDays,
    rating: parsed.data.rating,
    payable_balance: 0,
    is_active: true,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("payment_type") || msg.includes("default_tempo_days") || msg.includes("payment_term_check")) {
      return {
        ok: false,
        message:
          "Kolom jenis pembayaran & tempo supplier belum tersedia. Jalankan migrasi 20261218000025_inventory_categories_and_supplier_payment_tempo.sql di Supabase terlebih dahulu.",
      };
    }
    return { ok: false, message: `Gagal menambah supplier: ${error.message}` };
  }

  revalidatePath("/dashboard/supplier");
  return {
    ok: true,
    message: `Supplier "${parsed.data.name}" (${paymentTermLabel}) berhasil ditambahkan.`,
  };
}

const updateSupplierSchema = supplierPayloadSchema.extend({
  id: z.string().uuid("ID supplier tidak valid."),
  isActive: z.boolean().default(true),
});

export async function updateSupplierAction(
  input: z.input<typeof updateSupplierSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = updateSupplierSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data edit supplier tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const tempoDays = isImmediateSettlementPaymentType(parsed.data.paymentType)
    ? 0
    : parsed.data.defaultTempoDays;
  const paymentTermLabel = formatSupplierPaymentTermLabel(
    parsed.data.paymentType,
    tempoDays
  );

  const { error } = await admin
    .from("suppliers")
    .update({
      name: parsed.data.name,
      category: parsed.data.category,
      contact: parsed.data.contact,
      address: parsed.data.address,
      payment_term: paymentTermLabel,
      payment_type: parsed.data.paymentType,
      default_tempo_days: tempoDays,
      rating: parsed.data.rating,
      is_active: parsed.data.isActive,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null);

  if (error) {
    return { ok: false, message: `Gagal memperbarui supplier: ${error.message}` };
  }

  revalidatePath("/dashboard/supplier");
  return {
    ok: true,
    message: `Data supplier "${parsed.data.name}" berhasil diperbarui.`,
  };
}

const deleteSupplierSchema = z.object({
  id: z.string().uuid("ID supplier tidak valid."),
});

export async function deleteSupplierAction(
  input: z.infer<typeof deleteSupplierSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = deleteSupplierSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "ID supplier tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const { data: sup } = await admin
    .from("suppliers")
    .select("id, name, payable_balance")
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!sup) {
    return { ok: false, message: "Supplier tidak ditemukan." };
  }

  if (Number(sup.payable_balance ?? 0) > 0) {
    return {
      ok: false,
      message: `Supplier "${String(sup.name)}" masih memiliki hutang usaha Rp ${Number(sup.payable_balance).toLocaleString("id-ID")}. Lunasi hutang terlebih dahulu.`,
    };
  }

  const { error } = await admin
    .from("suppliers")
    .update({
      deleted_at: new Date().toISOString(),
      is_active: false,
    })
    .eq("id", parsed.data.id)
    .eq("outlet_id", staff.outletId);

  if (error) {
    return { ok: false, message: `Gagal menghapus supplier: ${error.message}` };
  }

  revalidatePath("/dashboard/supplier");
  return {
    ok: true,
    message: `Supplier "${String(sup.name)}" berhasil diarsipkan.`,
  };
}

const createPoSchema = z.object({
  supplierId: z.string().uuid(),
  ingredientId: z.string().uuid(),
  qty: z.number().positive("Kuantitas beli harus > 0."),
  unitCost: z.number().int().positive("Harga satuan harus > 0."),
  paymentType: z.string().trim().min(2).max(40).optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal jatuh tempo harus YYYY-MM-DD.")
    .nullable()
    .optional(),
  notes: z.string().trim().max(200).optional(),
});

export async function createPurchaseOrderAction(
  input: z.infer<typeof createPoSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const parsed = createPoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input PO tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const [{ data: sup }, { data: ing }] = await Promise.all([
    admin
      .from("suppliers")
      .select("*")
      .eq("id", parsed.data.supplierId)
      .eq("outlet_id", staff.outletId)
      .single(),
    admin
      .from("ingredients")
      .select("*")
      .eq("id", parsed.data.ingredientId)
      .eq("outlet_id", staff.outletId)
      .single(),
  ]);

  if (!sup || !ing) {
    return { ok: false, message: "Supplier atau bahan baku tidak ditemukan." };
  }

  const supTyped = sup as SupplierRow & {
    payment_type?: string | null;
    default_tempo_days?: number | null;
  };
  const effectivePaymentType =
    parsed.data.paymentType?.trim() ||
    supTyped.payment_type?.trim() ||
    String(sup.payment_term ?? "Tunai");
  const orderDateWib = toWibDateString();
  const isImmediate = isImmediateSettlementPaymentType(effectivePaymentType);
  const tempoDays = Number(supTyped.default_tempo_days ?? 0);
  const resolvedDueDate = isImmediate
    ? null
    : parsed.data.dueDate?.trim() ||
    (tempoDays > 0 ? computeDefaultDueDateWib(orderDateWib, tempoDays) : null);

  if (!isImmediate && !resolvedDueDate) {
    return {
      ok: false,
      message:
        "Tanggal jatuh tempo pembayaran wajib diisi untuk jenis pembayaran Tempo / kredit.",
    };
  }

  const subtotal = roundRupiah(parsed.data.qty * parsed.data.unitCost);
  const poNo = makeRefCode("PO");
  const itemJson: PurchaseOrderItemJson = {
    ingredient_id: ing.id,
    ingredient_name: ing.name,
    qty: parsed.data.qty,
    unit: ing.unit,
    unit_cost: parsed.data.unitCost,
    subtotal,
  };

  const { error } = await admin.from("purchase_orders").insert({
    outlet_id: staff.outletId,
    po_no: poNo,
    supplier_id: sup.id,
    supplier_name_snapshot: sup.name,
    order_date: orderDateWib,
    payment_type: effectivePaymentType,
    due_date: resolvedDueDate,
    status: "pending",
    items_summary: `${ing.name} ${parsed.data.qty} ${ing.unit}`,
    items_json: [itemJson],
    total_amount: subtotal,
    paid_amount: 0,
    notes: parsed.data.notes ?? null,
    created_by: staff.userId,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("due_date") || msg.includes("payment_type")) {
      return {
        ok: false,
        message:
          "Kolom payment_type / due_date pada PO belum tersedia. Jalankan migrasi 20261218000025_inventory_categories_and_supplier_payment_tempo.sql di Supabase terlebih dahulu.",
      };
    }
    return { ok: false, message: `Gagal membuat PO: ${error.message}` };
  }

  revalidatePath("/dashboard/supplier");
  return {
    ok: true,
    message: `Purchase Order ${poNo} (${effectivePaymentType}${resolvedDueDate ? `, Jatuh Tempo ${resolvedDueDate}` : ""}) ke ${sup.name} senilai Rp ${subtotal.toLocaleString("id-ID")} berhasil dibuat.`,
  };
}

export async function receivePurchaseOrderAction(input: {
  poId: string;
}): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"]);
  const admin = createSupabaseAdminClient();

  const { data: po } = await admin
    .from("purchase_orders")
    .select("*")
    .eq("id", input.poId)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!po) {
    return { ok: false, message: "Purchase Order tidak ditemukan." };
  }
  if (po.status === "diterima" || po.status === "lunas") {
    return { ok: false, message: "Purchase Order ini sudah diterima." };
  }

  const { data: sup } = await admin
    .from("suppliers")
    .select("*")
    .eq("id", po.supplier_id)
    .eq("outlet_id", staff.outletId)
    .single();

  const items = (po.items_json ?? []) as PurchaseOrderItemJson[];
  for (const item of items) {
    const { data: ing } = await admin
      .from("ingredients")
      .select("*")
      .eq("id", item.ingredient_id)
      .eq("outlet_id", staff.outletId)
      .single();
    if (!ing) continue;

    const stockBefore = Number(ing.current_stock);
    const stockAfter = Number((stockBefore + Number(item.qty)).toFixed(3));
    const storage = (ing.storage_stock as IngredientStorageStock) ?? {
      gudang: stockBefore,
      dapur: 0,
      bar: 0,
    };

    await admin
      .from("ingredients")
      .update({
        current_stock: stockAfter,
        unit_cost: item.unit_cost,
        storage_stock: {
          ...storage,
          gudang: Number(((storage.gudang ?? 0) + Number(item.qty)).toFixed(3)),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", ing.id)
      .eq("outlet_id", staff.outletId);

    await admin.from("stock_movements").insert({
      outlet_id: staff.outletId,
      ingredient_id: ing.id,
      movement_type: "po_receive",
      qty_delta: Number(item.qty),
      stock_before: stockBefore,
      stock_after: stockAfter,
      unit_cost: item.unit_cost,
      total_cost: item.subtotal,
      reference_type: "purchase_order",
      reference_id: po.po_no,
      notes: `Penerimaan ${po.po_no} dari ${po.supplier_name_snapshot}`,
      created_by: staff.userId,
    });
  }

  const rawPoPaymentType =
    typeof (po as Record<string, unknown>).payment_type === "string" &&
      String((po as Record<string, unknown>).payment_type).trim().length > 0
      ? String((po as Record<string, unknown>).payment_type).trim()
      : typeof (sup as Record<string, unknown> | null)?.payment_type === "string" &&
        String((sup as Record<string, unknown>).payment_type).trim().length > 0
        ? String((sup as Record<string, unknown>).payment_type).trim()
        : String(sup?.payment_term ?? "Tunai");

  const isImmediatePay = isImmediateSettlementPaymentType(rawPoPaymentType);
  const creditAccount = resolvePoReceiveCreditAccount(rawPoPaymentType);

  await admin
    .from("purchase_orders")
    .update({
      status: isImmediatePay ? "lunas" : "diterima",
      paid_amount: isImmediatePay ? po.total_amount : 0,
      received_at: new Date().toISOString(),
      paid_at: isImmediatePay ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", po.id);

  if (!isImmediatePay && sup) {
    await admin
      .from("suppliers")
      .update({
        payable_balance: Number(sup.payable_balance) + Number(po.total_amount),
        updated_at: new Date().toISOString(),
      })
      .eq("id", sup.id);
  }

  await admin.from("accounting_journals").insert({
    outlet_id: staff.outletId,
    journal_no: makeRefCode("JV-PO"),
    entry_date: toWibDateString(),
    description: `Penerimaan ${po.po_no} (${rawPoPaymentType}) — ${po.supplier_name_snapshot} (${po.items_summary})`,
    debit_account: "Persediaan Bahan Baku",
    credit_account: creditAccount,
    amount: Number(po.total_amount),
    source_type: "po_received",
    reference_id: po.po_no,
    created_by: staff.userId,
  });

  revalidatePath("/dashboard/supplier");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: isImmediatePay
      ? `PO ${po.po_no} (${rawPoPaymentType}) diterima & langsung lunas! Stok gudang bertambah & Jurnal Akuntansi Rp ${Number(po.total_amount).toLocaleString("id-ID")} tercatat.`
      : `PO ${po.po_no} (${rawPoPaymentType}) diterima! Stok gudang bertambah & Hutang Usaha Rp ${Number(po.total_amount).toLocaleString("id-ID")} tercatat.`,
  };
}

export async function paySupplierPurchaseOrderAction(input: {
  poId: string;
  paymentMethod?: "cash" | "transfer";
}): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner"]);
  const admin = createSupabaseAdminClient();

  const { data: po } = await admin
    .from("purchase_orders")
    .select("*")
    .eq("id", input.poId)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!po || po.status !== "diterima") {
    return {
      ok: false,
      message: "Hanya PO berstatus 'diterima' yang dapat dilunasi.",
    };
  }

  const { data: sup } = await admin
    .from("suppliers")
    .select("*")
    .eq("id", po.supplier_id)
    .single();

  const method = input.paymentMethod ?? "transfer";
  const creditAccount = resolvePoPayoffCreditAccount(method);

  await admin
    .from("purchase_orders")
    .update({
      status: "lunas",
      paid_amount: po.total_amount,
      paid_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", po.id);

  if (sup) {
    await admin
      .from("suppliers")
      .update({
        payable_balance: Math.max(
          0,
          Number(sup.payable_balance) - Number(po.total_amount)
        ),
        updated_at: new Date().toISOString(),
      })
      .eq("id", sup.id);
  }

  await admin.from("accounting_journals").insert({
    outlet_id: staff.outletId,
    journal_no: makeRefCode("JV-PAY"),
    entry_date: toWibDateString(),
    description: `Pelunasan Hutang ${po.po_no} (${method === "cash" ? "Tunai" : "Transfer"}) — ${po.supplier_name_snapshot}`,
    debit_account: "Hutang Usaha",
    credit_account: creditAccount,
    amount: Number(po.total_amount),
    source_type: "po_paid",
    reference_id: po.po_no,
    created_by: staff.userId,
  });

  revalidatePath("/dashboard/supplier");
  revalidatePath("/dashboard/keuangan");
  return {
    ok: true,
    message: `Hutang ${po.po_no} ke ${po.supplier_name_snapshot} berhasil dilunasi (${creditAccount}).`,
  };
}

// ============================================================================
// 5. TRANSFER / MUTASI STOK ANTAR LOKASI (GUDANG <-> DAPUR <-> BAR)
// ============================================================================

export interface StockTransferPageData {
  ingredients: IngredientRow[];
  transfers: StockTransferRow[];
  currentRole: string;
}

export async function getStockTransferPageData(): Promise<StockTransferPageData> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory_transfer"
  );
  const admin = createSupabaseAdminClient();

  const [ingRes, trfRes] = await Promise.all([
    admin
      .from("ingredients")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("stock_transfers")
      .select("*")
      .eq("outlet_id", staff.outletId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return {
    ingredients: (ingRes.data ?? []).map((r) => ({
      ...(r as IngredientRow),
      current_stock: Number(r.current_stock),
      min_stock: Number(r.min_stock),
      unit_cost: Number(r.unit_cost),
      storage_stock: (r.storage_stock as IngredientStorageStock) ?? {
        gudang: Number(r.current_stock),
        dapur: 0,
        bar: 0,
      },
    })),
    transfers: ((trfRes.data ?? []) as StockTransferRow[]).map((t) => ({
      ...t,
      qty: Number(t.qty),
      total_value: Number(t.total_value),
    })),
    currentRole: staff.role,
  };
}

const createTransferSchema = z.object({
  fromLocation: z.enum(["Gudang Utama", "Dapur Utama", "Bar Minuman"]),
  toLocation: z.enum(["Gudang Utama", "Dapur Utama", "Bar Minuman"]),
  ingredientId: z.string().uuid(),
  qty: z.number().positive("Kuantitas transfer harus > 0."),
  notes: z.string().trim().max(200).optional(),
});

function locationToKey(loc: string): keyof IngredientStorageStock {
  if (loc.toLowerCase().includes("dapur")) return "dapur";
  if (loc.toLowerCase().includes("bar")) return "bar";
  return "gudang";
}

export async function createStockTransferAction(
  input: z.infer<typeof createTransferSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const parsed = createTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input transfer tidak valid.",
    };
  }

  if (parsed.data.fromLocation === parsed.data.toLocation) {
    return {
      ok: false,
      message: "Lokasi asal dan lokasi tujuan tidak boleh sama.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", parsed.data.ingredientId)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!ing) {
    return { ok: false, message: "Bahan baku tidak ditemukan." };
  }

  const storage = (ing.storage_stock as IngredientStorageStock) ?? {
    gudang: Number(ing.current_stock),
    dapur: 0,
    bar: 0,
  };
  const fromKey = locationToKey(parsed.data.fromLocation);
  const availableAtOrigin = Number(storage[fromKey] ?? 0);

  if (parsed.data.qty > availableAtOrigin) {
    return {
      ok: false,
      message: `Stok di ${parsed.data.fromLocation} tidak cukup! Tersedia: ${availableAtOrigin} ${ing.unit}.`,
    };
  }

  const transferNo = makeRefCode("TRF");
  const totalValue = roundRupiah(parsed.data.qty * Number(ing.unit_cost));

  const { error } = await admin.from("stock_transfers").insert({
    outlet_id: staff.outletId,
    transfer_no: transferNo,
    transfer_date: new Date().toISOString().slice(0, 10),
    from_location: parsed.data.fromLocation,
    to_location: parsed.data.toLocation,
    ingredient_id: ing.id,
    ingredient_name_snapshot: ing.name,
    qty: parsed.data.qty,
    unit: ing.unit,
    total_value: totalValue,
    status: "pending",
    sender_name: staff.fullName,
    notes: parsed.data.notes ?? null,
    created_by: staff.userId,
  });

  if (error) {
    return { ok: false, message: `Gagal membuat transfer: ${error.message}` };
  }

  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Request Transfer ${transferNo} (${parsed.data.fromLocation} → ${parsed.data.toLocation}) berhasil dibuat dan menunggu approval.`,
  };
}

export async function approveStockTransferAction(input: {
  transferId: string;
}): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "cashier"]);
  const admin = createSupabaseAdminClient();

  const { data: trf } = await admin
    .from("stock_transfers")
    .select("*")
    .eq("id", input.transferId)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!trf || trf.status !== "pending") {
    return { ok: false, message: "Transfer stok tidak dalam status pending." };
  }

  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", trf.ingredient_id)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!ing) {
    return { ok: false, message: "Bahan baku tidak ditemukan." };
  }

  const storage = (ing.storage_stock as IngredientStorageStock) ?? {
    gudang: Number(ing.current_stock),
    dapur: 0,
    bar: 0,
  };
  const fromKey = locationToKey(trf.from_location);
  const available = Number(storage[fromKey] ?? 0);
  if (Number(trf.qty) > available) {
    return {
      ok: false,
      message: `Stok ${trf.from_location} tidak mencukupi (${available} ${trf.unit}).`,
    };
  }

  storage[fromKey] = Number((available - Number(trf.qty)).toFixed(3));

  await admin
    .from("ingredients")
    .update({
      storage_stock: storage,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ing.id)
    .eq("outlet_id", staff.outletId);

  await admin
    .from("stock_transfers")
    .update({
      status: "in_transit",
      approved_by: staff.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", trf.id);

  await admin.from("accounting_journals").insert({
    outlet_id: staff.outletId,
    journal_no: makeRefCode("JV-TRF1"),
    entry_date: toWibDateString(),
    description: `Transfer ${trf.transfer_no} (${trf.from_location} → ${trf.to_location}) In-Transit`,
    debit_account: "Persediaan In-Transit",
    credit_account: `Persediaan ${trf.from_location}`,
    amount: Number(trf.total_value),
    source_type: "transfer",
    reference_id: trf.transfer_no,
    created_by: staff.userId,
  });

  await admin.from("stock_movements").insert({
    outlet_id: staff.outletId,
    ingredient_id: ing.id,
    movement_type: "transfer_out",
    qty_delta: -Number(trf.qty),
    stock_before: Number(ing.current_stock),
    stock_after: Number(ing.current_stock),
    unit_cost: Number(ing.unit_cost),
    total_cost: Number(trf.total_value),
    location: trf.from_location as WarehouseLocation,
    reference_type: "transfer",
    reference_id: trf.transfer_no,
    notes: `Transfer keluar dari ${trf.from_location} → ${trf.to_location}`,
    created_by: staff.userId,
  });

  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Transfer ${trf.transfer_no} di-approve (In-Transit). Stok ${trf.from_location} dikurangi & Jurnal In-Transit tercatat.`,
  };
}

export async function receiveStockTransferAction(input: {
  transferId: string;
}): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const admin = createSupabaseAdminClient();

  const { data: trf } = await admin
    .from("stock_transfers")
    .select("*")
    .eq("id", input.transferId)
    .eq("outlet_id", staff.outletId)
    .single();

  if (!trf || trf.status !== "in_transit") {
    return {
      ok: false,
      message: "Hanya transfer berstatus In-Transit yang dapat diterima.",
    };
  }

  const { data: ing } = await admin
    .from("ingredients")
    .select("*")
    .eq("id", trf.ingredient_id)
    .eq("outlet_id", staff.outletId)
    .single();

  if (ing) {
    const storage = (ing.storage_stock as IngredientStorageStock) ?? {
      gudang: Number(ing.current_stock),
      dapur: 0,
      bar: 0,
    };
    const toKey = locationToKey(trf.to_location);
    storage[toKey] = Number(
      (Number(storage[toKey] ?? 0) + Number(trf.qty)).toFixed(3)
    );

    await admin
      .from("ingredients")
      .update({
        storage_stock: storage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ing.id)
      .eq("outlet_id", staff.outletId);
  }

  await admin
    .from("stock_transfers")
    .update({
      status: "received",
      receiver_name: staff.fullName,
      received_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", trf.id);

  await admin.from("accounting_journals").insert({
    outlet_id: staff.outletId,
    journal_no: makeRefCode("JV-TRF2"),
    entry_date: toWibDateString(),
    description: `Penerimaan Transfer ${trf.transfer_no} di ${trf.to_location}`,
    debit_account: `Persediaan ${trf.to_location}`,
    credit_account: "Persediaan In-Transit",
    amount: Number(trf.total_value),
    source_type: "transfer",
    reference_id: trf.transfer_no,
    created_by: staff.userId,
  });

  if (ing) {
    await admin.from("stock_movements").insert({
      outlet_id: staff.outletId,
      ingredient_id: ing.id,
      movement_type: "transfer_in",
      qty_delta: Number(trf.qty),
      stock_before: Number(ing.current_stock),
      stock_after: Number(ing.current_stock),
      unit_cost: Number(ing.unit_cost),
      total_cost: Number(trf.total_value),
      location: trf.to_location as WarehouseLocation,
      reference_type: "transfer",
      reference_id: trf.transfer_no,
      notes: `Transfer masuk dari ${trf.from_location} → ${trf.to_location}`,
      created_by: staff.userId,
    });
  }

  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");

  return {
    ok: true,
    message: `Transfer ${trf.transfer_no} diterima di ${trf.to_location}! Stok & jurnal selesai diperbarui.`,
  };
}

export interface OutletStockCardRowView extends StockMovementRow {
  ingredient_name: string;
  unit: string;
  category: string;
}

export interface OutletStockCardData {
  outletName: string;
  ingredients: Array<{ id: string; name: string; unit: string; current_stock: number }>;
  movements: OutletStockCardRowView[];
  filterLabel: string;
}

export async function getOutletStockCardData(params?: {
  ingredientId?: string;
  startDate?: string;
  endDate?: string;
  movementType?: string;
  showAllDates?: boolean;
}): Promise<
  OutletStockCardData & { activeStartDate: string; activeEndDate: string }
> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory"
  );
  const admin = createSupabaseAdminClient();
  const todayWib = toWibDateString();
  const useAllDates = params?.showAllDates === true;
  const resolvedStart = useAllDates ? "" : params?.startDate || todayWib;
  const resolvedEnd = useAllDates ? "" : params?.endDate || resolvedStart;

  const [outletRes, ingRes, movRes] = await Promise.all([
    admin.from("outlets").select("name").eq("id", staff.outletId).maybeSingle(),
    admin
      .from("ingredients")
      .select("id, name, unit, category, current_stock")
      .eq("outlet_id", staff.outletId)
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    (() => {
      let q = admin
        .from("stock_movements")
        .select("*")
        .eq("outlet_id", staff.outletId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (params?.ingredientId && params.ingredientId !== "all") {
        q = q.eq("ingredient_id", params.ingredientId);
      }
      if (params?.movementType && params.movementType !== "all") {
        q = q.eq("movement_type", params.movementType);
      }
      if (!useAllDates) {
        const range = parseWibDateRange(resolvedStart, resolvedEnd);
        if (range) {
          q = q.gte("created_at", range.startIso).lte("created_at", range.endIso);
        }
      }
      return q;
    })(),
  ]);

  const rawMovements = (movRes.data ?? []) as StockMovementRow[];
  const actorIds = Array.from(
    new Set(
      rawMovements
        .filter((m) => !m.created_by_name && m.created_by)
        .map((m) => String(m.created_by))
    )
  );
  const { data: actorProfiles } =
    actorIds.length > 0
      ? await admin.from("profiles").select("id, full_name").in("id", actorIds)
      : { data: [] };
  const actorMap = new Map(
    (actorProfiles ?? []).map((p) => [String(p.id), String(p.full_name)])
  );

  const ingMap = new Map(
    (ingRes.data ?? []).map((i) => [
      String(i.id),
      {
        name: String(i.name),
        unit: String(i.unit),
        category: String(i.category ?? "Bahan Umum"),
      },
    ])
  );

  const range = useAllDates
    ? null
    : parseWibDateRange(resolvedStart, resolvedEnd);
  return {
    outletName: String(outletRes.data?.name ?? "Outlet Aktif"),
    ingredients: (ingRes.data ?? []).map((i) => ({
      id: String(i.id),
      name: String(i.name),
      unit: String(i.unit),
      current_stock: Number(i.current_stock ?? 0),
    })),
    movements: rawMovements.map((m) => {
      const ing = ingMap.get(m.ingredient_id);
      return {
        ...m,
        qty_delta: Number(m.qty_delta),
        stock_before: Number(m.stock_before),
        stock_after: Number(m.stock_after),
        created_by_name:
          m.created_by_name ||
          (m.created_by ? actorMap.get(m.created_by) : null) ||
          "Sistem / POS",
        ingredient_name: ing?.name ?? "Bahan Baku",
        unit: ing?.unit ?? "pcs",
        category: ing?.category ?? "Bahan Umum",
      };
    }),
    filterLabel: useAllDates
      ? "Semua Tanggal (500 Transaksi Terakhir)"
      : range?.label ?? `Hari Ini (${resolvedStart})`,
    activeStartDate: resolvedStart,
    activeEndDate: resolvedEnd,
  };
}

// ============================================================================
// 8. MASTER MINIMAL STOK OUTLET (ACUAN REQUEST BARANG KE GUDANG UMUM)
// ============================================================================

export interface OutletMinStockPageData {
  outletId: string;
  outletName: string;
  items: IngredientRow[];
}

export async function getOutletMinStockPageData(): Promise<OutletMinStockPageData> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory"
  );
  const admin = createSupabaseAdminClient();
  const outletId =
    resolveWritableOutletId({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId,
    }) ?? staff.outletId;

  const [outletRes, ingRes] = await Promise.all([
    admin.from("outlets").select("name").eq("id", outletId).maybeSingle(),
    admin
      .from("ingredients")
      .select("*")
      .eq("outlet_id", outletId)
      .is("deleted_at", null)
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  return {
    outletId,
    outletName: String(outletRes.data?.name ?? "Outlet Aktif"),
    items: (
      (ingRes.data ?? []) as Array<Record<string, unknown>>
    ).map(normalizeIngredientRow),
  };
}

const saveOutletMinStocksSchema = z.object({
  updates: z
    .array(
      z.object({
        ingredientId: z.string().uuid("ID barang outlet tidak valid."),
        minStock: z.number().min(0, "Minimal stok tidak boleh negatif."),
      })
    )
    .min(1, "Minimal 1 data minimal stok diubah."),
});

export async function saveOutletMinStocksAction(
  rawInput: z.infer<typeof saveOutletMinStocksSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory"
  );
  const parsed = saveOutletMinStocksSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data minimal stok tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const outletId =
    resolveWritableOutletId({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId,
    }) ?? staff.outletId;

  const nowIso = new Date().toISOString();
  for (const row of parsed.data.updates) {
    const cleanMin = roundStockQty(row.minStock);
    const { error } = await admin
      .from("ingredients")
      .update({
        min_stock: cleanMin,
        updated_at: nowIso,
      })
      .eq("id", row.ingredientId)
      .eq("outlet_id", outletId)
      .is("deleted_at", null);

    if (error) {
      return {
        ok: false,
        message: `Gagal menyimpan minimal stok: ${error.message}`,
      };
    }
  }

  revalidatePath("/dashboard/inventory/min-stok");
  revalidatePath("/dashboard/request-barang");
  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard/inventory");

  return {
    ok: true,
    message:
      parsed.data.updates.length === 1
        ? "Minimal stok barang berhasil diperbarui."
        : `${parsed.data.updates.length} minimal stok barang berhasil diperbarui.`,
  };
}

