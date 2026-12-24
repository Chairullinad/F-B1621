"use server";

import ExcelJS from "exceljs";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import {
  allocatePoItemLandedUnitCosts,
  calculateEffectiveUnitHpp,
  calculatePurchaseOrderTotals,
  calculateWeightedAverageUnitCost,
  computeStockAfterDelta,
  roundStockQty,
  WAREHOUSE_UNITS,
} from "@/lib/central-warehouse";
import { parseWibDateRange, toWibDateString } from "@/lib/datetime";
import { roundRupiah } from "@/lib/money";
import {
  computeDefaultDueDateWib,
  isImmediateSettlementPaymentType,
  resolvePoPayoffCreditAccount,
  resolvePoReceiveCreditAccount,
} from "@/lib/supplier-po";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  CentralIngredientRow,
  CentralInventoryCategoryRow,
  CentralOutletItemMappingRow,
  CentralPurchaseOrderRow,
  CentralStockMovementRow,
  CentralStockOpnameRow,
  CentralSupplierRow,
  IngredientUnit,
  PurchaseOrderItemJson,
  StockOpnameItemJson,
} from "@/lib/types/database";
import { requireStaffRole, type ActionResult } from "./auth";

function makeCentralDocNo(prefix: string, dateYmd?: string): string {
  const ymd = (dateYmd ?? toWibDateString()).slice(2, 10).replace(/-/g, "");
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rnd}`;
}

function isMissingCentralSchemaError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("could not find the table") ||
    lower.includes("schema cache")
  );
}

function formatCentralSchemaHint(message: string): string {
  if (isMissingCentralSchemaError(message)) {
    return "Tabel Gudang Umum belum dimigrasi di Supabase. Jalankan file migrasi 20261218000026_central_warehouse_and_distribution.sql terlebih dahulu.";
  }
  return message;
}

function revalidateWarehousePaths(): void {
  revalidateTag("sidebar_badges");
  revalidatePath("/dashboard/gudang-umum");
  revalidatePath("/dashboard/gudang-umum/min-stok");
  revalidatePath("/dashboard/gudang-umum/restok-alert");
  revalidatePath("/dashboard/gudang-umum/kategori");
  revalidatePath("/dashboard/gudang-umum/supplier");
  revalidatePath("/dashboard/gudang-umum/po");
  revalidatePath("/dashboard/gudang-umum/opname");
  revalidatePath("/dashboard/gudang-umum/kartu-stok");
  revalidatePath("/dashboard/gudang-umum/distribusi");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard/request-barang");
  revalidatePath("/dashboard/opname");
  revalidatePath("/dashboard/keuangan");
}

const unitEnumSchema = z.enum(
  WAREHOUSE_UNITS as unknown as [IngredientUnit, ...IngredientUnit[]]
);

// ============================================================================
// 1. MASTER KATEGORI, BARANG GUDANG UMUM, & PEMETAAN KE OUTLET
// ============================================================================

export interface CentralOutletMappingView extends CentralOutletItemMappingRow {
  outlet_name: string;
  outlet_stock: number;
}

export interface CentralCatalogData {
  schemaReady: boolean;
  schemaMessage?: string;
  categories: CentralInventoryCategoryRow[];
  ingredients: CentralIngredientRow[];
  mappings: CentralOutletMappingView[];
  outlets: Array<{ id: string; name: string }>;
  stats: {
    totalItems: number;
    lowStockCount: number;
    totalAssetValue: number;
    mappedOutletsCount: number;
    pendingRequestsCount: number;
    incomingCentralTransfersCount: number;
  };
}

async function syncOutletIngredientsToCentralInternal(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  actorId: string;
  actorName: string;
}): Promise<{ insertedCount: number; mappedCount: number }> {
  const { admin, actorId, actorName } = params;
  const [{ data: outletIngs }, { data: centralCats }, { data: centralIngs }, { data: existingMaps }] =
    await Promise.all([
      admin
        .from("ingredients")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      admin
        .from("central_inventory_categories")
        .select("id, name")
        .is("deleted_at", null),
      admin
        .from("central_ingredients")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      admin
        .from("central_outlet_item_mappings")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
    ]);

  if (!outletIngs || outletIngs.length === 0) {
    return { insertedCount: 0, mappedCount: 0 };
  }

  const catByKey = new Map<string, { id: string; name: string }>(
    (centralCats ?? []).map((c) => [
      String(c.name).trim().toLowerCase(),
      { id: String(c.id), name: String(c.name) },
    ])
  );

  let sortIdx = (centralCats?.length ?? 0) + 1;
  for (const row of outletIngs) {
    const catName = String(row.category ?? "Bahan Umum").trim() || "Bahan Umum";
    const key = catName.toLowerCase();
    if (!catByKey.has(key)) {
      const { data: createdCat } = await admin
        .from("central_inventory_categories")
        .insert({
          name: catName,
          sort_order: sortIdx++,
          is_active: true,
          created_by: actorId,
          created_by_name: actorName,
        })
        .select("id, name")
        .maybeSingle();
      if (createdCat) {
        catByKey.set(key, {
          id: String(createdCat.id),
          name: String(createdCat.name),
        });
      }
    }
  }

  const outletIngById = new Map(
    outletIngs.map((row) => [String(row.id), row as Record<string, unknown>])
  );

  const centralById = new Map(
    (centralIngs ?? []).map((row) => [String(row.id), row as Record<string, unknown>])
  );

  // Helper untuk membuat 1 central_ingredient baru milik 1 outlet
  const createCentralFromOutletIng = async (
    row: Record<string, unknown>
  ): Promise<string | null> => {
    const ingName = String(row.name ?? "").trim();
    const ingUnit = String(row.unit ?? "pcs").trim();
    if (!ingName) return null;

    const catName = String(row.category ?? "Bahan Umum").trim() || "Bahan Umum";
    const catMeta = catByKey.get(catName.toLowerCase());
    const unitCost = Math.max(0, Number(row.unit_cost ?? 0));
    const rawBuy = Math.max(0, Number(row.purchase_price ?? 0));
    const buyPrice = rawBuy > 0 ? rawBuy : unitCost;
    const sellPrice = Math.max(0, Number(row.selling_price ?? 0));

    const basePayload = {
      sku: null,
      name: ingName,
      category_id: catMeta?.id ?? null,
      category: catMeta?.name ?? catName,
      unit: ingUnit,
      current_stock: 0,
      min_stock: Math.max(0, Number(row.min_stock ?? 0)),
      unit_cost: unitCost,
      notes: null,
      is_active: true,
      created_by: actorId,
      created_by_name: actorName,
      updated_by: actorId,
    };

    let { data: inserted, error: insErr } = await admin
      .from("central_ingredients")
      .insert({
        ...basePayload,
        purchase_price: buyPrice,
        purchase_discount: Math.max(0, Number(row.purchase_discount ?? 0)),
        shipping_cost: Math.max(0, Number(row.shipping_cost ?? 0)),
        ppn_amount: Math.max(0, Number(row.ppn_amount ?? 0)),
        selling_price: sellPrice,
        max_stock: Math.max(0, Number(row.max_stock ?? 0)),
        loss_tolerance_percent: Math.max(
          0,
          Number(row.loss_tolerance_percent ?? 0)
        ),
      })
      .select("id")
      .maybeSingle();

    if (insErr && isMissingPricingColumnError(insErr.message)) {
      const retry = await admin
        .from("central_ingredients")
        .insert(basePayload)
        .select("id")
        .maybeSingle();
      inserted = retry.data;
      insErr = retry.error;
    }

    return !insErr && inserted?.id ? String(inserted.id) : null;
  };

  let insertedCount = 0;
  let mappedCount = 0;

  // 1. Jika ada 1 central_ingredient terpetakan ke lebih dari 1 outlet,
  //    pisahkan pemetaan ke-2, ke-3, dst agar aturan 1 barang = 1 outlet terpenuhi.
  const usedCentralIds = new Set<string>();
  const mappedOutletIngIds = new Set<string>();

  for (const m of existingMaps ?? []) {
    const mapId = String(m.id);
    const cId = String(m.central_ingredient_id);
    const oIngId = String(m.outlet_ingredient_id);
    const outletIng = outletIngById.get(oIngId);

    if (!usedCentralIds.has(cId)) {
      usedCentralIds.add(cId);
      mappedOutletIngIds.add(oIngId);

      // Lengkapi data kosong (min_stock / purchase_price / unit_cost / selling_price) dari item outlet jika masih 0
      const existingCentral = centralById.get(cId);
      if (existingCentral && outletIng) {
        const curMin = Number(existingCentral.min_stock ?? 0);
        const outMin = Math.max(0, Number(outletIng.min_stock ?? 0));
        const curUnitCost = Number(existingCentral.unit_cost ?? 0);
        const outUnitCost = Math.max(0, Number(outletIng.unit_cost ?? 0));
        const curBuy = Number(existingCentral.purchase_price ?? 0);
        const outBuy =
          Number(outletIng.purchase_price ?? 0) > 0
            ? Number(outletIng.purchase_price)
            : outUnitCost;
        const curSell = Number(existingCentral.selling_price ?? 0);
        const outSell = Math.max(0, Number(outletIng.selling_price ?? 0));

        const patch: Record<string, unknown> = {};
        if (curMin === 0 && outMin > 0) patch.min_stock = outMin;
        if (curUnitCost === 0 && outUnitCost > 0) patch.unit_cost = outUnitCost;
        if (curBuy === 0 && (curUnitCost > 0 || outBuy > 0)) {
          patch.purchase_price = curUnitCost > 0 ? curUnitCost : outBuy;
        }
        if (curSell === 0 && outSell > 0) patch.selling_price = outSell;

        if (Object.keys(patch).length > 0) {
          await admin.from("central_ingredients").update(patch).eq("id", cId);
        }
      }
      continue;
    }

    // Duplikat outlet pada 1 central_ingredient -> buat central_ingredient baru 1-to-1
    if (outletIng) {
      const splitCentralId = await createCentralFromOutletIng(outletIng);
      if (splitCentralId) {
        await admin
          .from("central_outlet_item_mappings")
          .update({
            central_ingredient_id: splitCentralId,
            mapped_by: actorId,
            mapped_by_name: actorName,
          })
          .eq("id", mapId);
        usedCentralIds.add(splitCentralId);
        mappedOutletIngIds.add(oIngId);
        insertedCount += 1;
      }
    }
  }

  // 2. Backfill barang outlet yang belum memiliki pemetaan sama sekali: 1 barang outlet = 1 barang Gudang Umum
  const unmappedCentralByKey = new Map<string, string>();
  for (const c of centralIngs ?? []) {
    const cid = String(c.id);
    if (usedCentralIds.has(cid)) continue;
    unmappedCentralByKey.set(
      `${String(c.name).trim().toLowerCase()}::${String(c.unit).trim().toLowerCase()}`,
      cid
    );
  }

  const newMappings: Array<Record<string, unknown>> = [];
  for (const row of outletIngs) {
    const oIngId = String(row.id);
    if (mappedOutletIngIds.has(oIngId)) continue;

    const ingName = String(row.name ?? "").trim();
    const ingUnit = String(row.unit ?? "pcs").trim();
    if (!ingName) continue;
    const itemKey = `${ingName.toLowerCase()}::${ingUnit.toLowerCase()}`;

    let targetCentralId = unmappedCentralByKey.get(itemKey);
    if (targetCentralId) {
      unmappedCentralByKey.delete(itemKey);
      usedCentralIds.add(targetCentralId);
    } else {
      const createdId = await createCentralFromOutletIng(
        row as Record<string, unknown>
      );
      if (!createdId) continue;
      targetCentralId = createdId;
      usedCentralIds.add(targetCentralId);
      insertedCount += 1;
    }

    mappedOutletIngIds.add(oIngId);
    newMappings.push({
      central_ingredient_id: targetCentralId,
      outlet_id: String(row.outlet_id),
      outlet_ingredient_id: oIngId,
      is_active: true,
      mapped_by: actorId,
      mapped_by_name: actorName,
    });
    mappedCount += 1;
  }

  if (newMappings.length > 0) {
    await admin.from("central_outlet_item_mappings").insert(newMappings);
  }

  return { insertedCount, mappedCount };
}

export async function syncOutletIngredientsToCentralWarehouseAction(): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();
  const res = await syncOutletIngredientsToCentralInternal({
    admin,
    actorId: staff.userId,
    actorName: staff.fullName,
  });
  revalidateWarehousePaths();
  return {
    ok: true,
    message:
      res.insertedCount > 0 || res.mappedCount > 0
        ? `Sinkronisasi selesai: ${res.insertedCount} barang baru masuk ke Gudang Umum & ${res.mappedCount} pemetaan outlet ditambahkan.`
        : "Semua barang di outlet sudah terdaftar dan terpetakan di Gudang Umum.",
  };
}

export interface CentralCategoryMasterData {
  schemaReady: boolean;
  schemaMessage?: string;
  categories: Array<
    CentralInventoryCategoryRow & {
      ingredientCount: number;
      supplierCount: number;
    }
  >;
}

export async function getCentralCategoryMasterData(): Promise<CentralCategoryMasterData> {
  await requireStaffRole(["owner", "warehouse"], "gudang_kategori");
  const admin = createSupabaseAdminClient();

  const [catRes, ingRes, supRes] = await Promise.all([
    admin
      .from("central_inventory_categories")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    admin
      .from("central_ingredients")
      .select("id, category_id")
      .is("deleted_at", null),
    admin
      .from("central_suppliers")
      .select("id, category_id")
      .is("deleted_at", null),
  ]);

  const errMsg = catRes.error?.message || ingRes.error?.message || supRes.error?.message;
  if (errMsg && isMissingCentralSchemaError(errMsg)) {
    return {
      schemaReady: false,
      schemaMessage: formatCentralSchemaHint(errMsg),
      categories: [],
    };
  }

  const ingCounts = new Map<string, number>();
  for (const r of ingRes.data ?? []) {
    if (!r.category_id) continue;
    const cid = String(r.category_id);
    ingCounts.set(cid, (ingCounts.get(cid) ?? 0) + 1);
  }

  const supCounts = new Map<string, number>();
  for (const r of supRes.data ?? []) {
    if (!r.category_id) continue;
    const cid = String(r.category_id);
    supCounts.set(cid, (supCounts.get(cid) ?? 0) + 1);
  }

  return {
    schemaReady: true,
    categories: ((catRes.data ?? []) as CentralInventoryCategoryRow[]).map((c) => ({
      ...c,
      ingredientCount: ingCounts.get(c.id) ?? 0,
      supplierCount: supCounts.get(c.id) ?? 0,
    })),
  };
}

export async function getCentralWarehouseCatalogData(
  requiredPermission:
    | "gudang_umum"
    | "gudang_min_stock"
    | "gudang_restok_alert" = "gudang_umum"
): Promise<CentralCatalogData> {
  const staff = await requireStaffRole(
    ["owner", "warehouse"],
    requiredPermission
  );
  const admin = createSupabaseAdminClient();
  const isCatalogMain = requiredPermission === "gudang_umum";
  const emptyRes = Promise.resolve({ data: [], error: null, count: 0 });

  const [
    catRes,
    initialIngRes,
    initialMapRes,
    outletRes,
    outletIngRes,
    reqRes,
    incomingTrfRes,
  ] = await Promise.all([
    admin
      .from("central_inventory_categories")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    admin
      .from("central_ingredients")
      .select("*")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    admin
      .from("central_outlet_item_mappings")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    admin
      .from("outlets")
      .select("id, name")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    isCatalogMain
      ? admin
          .from("ingredients")
          .select("id, current_stock, min_stock, unit_cost")
          .is("deleted_at", null)
      : emptyRes,
    isCatalogMain
      ? admin
          .from("outlet_stock_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
      : emptyRes,
    isCatalogMain
      ? admin
          .from("warehouse_transfers")
          .select("id", { count: "exact", head: true })
          .eq("target_type", "central")
          .eq("status", "pending_receipt")
      : emptyRes,
  ]);

  let ingRes = initialIngRes;
  let mapRes = initialMapRes;

  let hasMultiOutletMapping = false;
  if (!mapRes.error && mapRes.data) {
    const seen = new Set<string>();
    for (const row of mapRes.data) {
      const cid = String(row.central_ingredient_id);
      if (seen.has(cid)) {
        hasMultiOutletMapping = true;
        break;
      }
      seen.add(cid);
    }
  }

  if (
    isCatalogMain &&
    ((!ingRes.error && (ingRes.data?.length ?? 0) === 0) ||
      hasMultiOutletMapping)
  ) {
    await syncOutletIngredientsToCentralInternal({
      admin,
      actorId: staff.userId,
      actorName: staff.fullName,
    });
    const [refetchedIng, refetchedMap] = await Promise.all([
      admin
        .from("central_ingredients")
        .select("*")
        .is("deleted_at", null)
        .order("name", { ascending: true }),
      admin
        .from("central_outlet_item_mappings")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
    ]);
    ingRes = refetchedIng;
    mapRes = refetchedMap;
  }

  const firstErr =
    catRes.error?.message ||
    ingRes.error?.message ||
    mapRes.error?.message ||
    reqRes.error?.message ||
    incomingTrfRes.error?.message;

  const outlets = (outletRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));

  if (firstErr && isMissingCentralSchemaError(firstErr)) {
    return {
      schemaReady: false,
      schemaMessage: formatCentralSchemaHint(firstErr),
      categories: [],
      ingredients: [],
      mappings: [],
      outlets,
      stats: {
        totalItems: 0,
        lowStockCount: 0,
        totalAssetValue: 0,
        mappedOutletsCount: 0,
        pendingRequestsCount: 0,
        incomingCentralTransfersCount: 0,
      },
    };
  }

  const outletNameMap = new Map(outlets.map((o) => [o.id, o.name]));
  const outletStockMap = new Map<string, number>();
  const outletMetaMap = new Map<
    string,
    { minStock: number; unitCost: number }
  >();
  for (const row of outletIngRes.data ?? []) {
    const idStr = String(row.id);
    outletStockMap.set(idStr, Number(row.current_stock ?? 0));
    outletMetaMap.set(idStr, {
      minStock: Number(row.min_stock ?? 0),
      unitCost: Number(row.unit_cost ?? 0),
    });
  }

  const mappings: CentralOutletMappingView[] = (
    (mapRes.data ?? []) as CentralOutletItemMappingRow[]
  ).map((m) => ({
    ...m,
    outlet_name: outletNameMap.get(m.outlet_id) ?? "Outlet",
    outlet_stock: outletStockMap.get(m.outlet_ingredient_id) ?? 0,
  }));

  const primaryOutletMetaByCentral = new Map<
    string,
    { minStock: number; unitCost: number }
  >();
  for (const m of mappings) {
    if (!primaryOutletMetaByCentral.has(m.central_ingredient_id)) {
      const meta = outletMetaMap.get(m.outlet_ingredient_id);
      if (meta) primaryOutletMetaByCentral.set(m.central_ingredient_id, meta);
    }
  }

  const ingredients = ((ingRes.data ?? []) as CentralIngredientRow[]).map(
    (item) => {
      const linkedMeta = primaryOutletMetaByCentral.get(item.id);
      const rawUnitCost = Number(item.unit_cost ?? 0);
      const unitCost =
        rawUnitCost > 0 ? rawUnitCost : linkedMeta?.unitCost ?? 0;
      const rawBuy = Number(item.purchase_price ?? 0);
      const rawDisc = Number(item.purchase_discount ?? 0);
      const rawShip = Number(item.shipping_cost ?? 0);
      const rawPpn = Number(item.ppn_amount ?? 0);
      const resolvedBuy =
        rawBuy > 0
          ? rawBuy
          : rawDisc === 0 && rawShip === 0 && rawPpn === 0
            ? unitCost
            : 0;
      const rawMin = Number(item.min_stock ?? 0);
      const resolvedMin = rawMin > 0 ? rawMin : linkedMeta?.minStock ?? 0;

      return {
        ...item,
        current_stock: Number(item.current_stock ?? 0),
        min_stock: resolvedMin,
        max_stock: Number(item.max_stock ?? 0),
        unit_cost: unitCost,
        purchase_price: resolvedBuy,
        purchase_discount: rawDisc,
        shipping_cost: rawShip,
        ppn_amount: rawPpn,
        selling_price: Number(item.selling_price ?? 0),
        loss_tolerance_percent: Number(item.loss_tolerance_percent ?? 0),
      };
    }
  );

  const lowStockCount = ingredients.filter(
    (i) => i.is_active && i.current_stock <= i.min_stock
  ).length;
  const totalAssetValue = ingredients.reduce(
    (sum, i) => sum + Math.round(Math.max(0, i.current_stock) * i.unit_cost),
    0
  );

  return {
    schemaReady: true,
    categories: (catRes.data ?? []) as CentralInventoryCategoryRow[],
    ingredients,
    mappings,
    outlets,
    stats: {
      totalItems: ingredients.length,
      lowStockCount,
      totalAssetValue,
      mappedOutletsCount: mappings.length,
      pendingRequestsCount: reqRes.count ?? 0,
      incomingCentralTransfersCount: incomingTrfRes.count ?? 0,
    },
  };
}

// --- CRUD Kategori Gudang Umum ---
const centralCategorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(2, "Nama kategori minimal 2 karakter.")
    .max(60, "Nama kategori maksimal 60 karakter."),
  description: z.string().trim().max(200).optional(),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

export async function upsertCentralCategoryAction(
  rawInput: z.infer<typeof centralCategorySchema>
): Promise<ActionResult> {
  const parsed = centralCategorySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data kategori tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_kategori");
  const admin = createSupabaseAdminClient();
  const { id, name, description, sortOrder } = parsed.data;

  // Cek duplikat nama (case-insensitive)
  const { data: dupRows } = await admin
    .from("central_inventory_categories")
    .select("id, name")
    .is("deleted_at", null);

  const conflict = (dupRows ?? []).find(
    (r) =>
      String(r.name).trim().toLowerCase() === name.toLowerCase() &&
      String(r.id) !== (id ?? "")
  );
  if (conflict) {
    return {
      ok: false,
      message: `Kategori "${name}" sudah ada di Master Kategori Gudang Umum.`,
    };
  }

  if (id) {
    const { data: prev } = await admin
      .from("central_inventory_categories")
      .select("name")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle();

    const { error } = await admin
      .from("central_inventory_categories")
      .update({
        name,
        description: description || null,
        sort_order: sortOrder,
      })
      .eq("id", id);

    if (error) {
      return { ok: false, message: formatCentralSchemaHint(error.message) };
    }

    if (prev && prev.name !== name) {
      await Promise.all([
        admin
          .from("central_ingredients")
          .update({ category: name })
          .eq("category_id", id)
          .is("deleted_at", null),
        admin
          .from("central_suppliers")
          .update({ category: name })
          .eq("category_id", id)
          .is("deleted_at", null),
      ]);
    }

    revalidateWarehousePaths();
    return { ok: true, message: `Kategori "${name}" berhasil diperbarui.` };
  }

  const { error } = await admin.from("central_inventory_categories").insert({
    name,
    description: description || null,
    sort_order: sortOrder,
    is_active: true,
    created_by: staff.userId,
    created_by_name: staff.fullName,
  });

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `Kategori "${name}" ditambahkan ke Master Gudang Umum.`,
  };
}

export async function deleteCentralCategoryAction(
  categoryId: string
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(categoryId).success) {
    return { ok: false, message: "ID kategori tidak valid." };
  }
  await requireStaffRole(["owner", "warehouse"], "gudang_kategori");
  const admin = createSupabaseAdminClient();

  const [ingUseRes, supUseRes] = await Promise.all([
    admin
      .from("central_ingredients")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId)
      .is("deleted_at", null),
    admin
      .from("central_suppliers")
      .select("id", { count: "exact", head: true })
      .eq("category_id", categoryId)
      .is("deleted_at", null),
  ]);

  const usedCount = (ingUseRes.count ?? 0) + (supUseRes.count ?? 0);
  if (usedCount > 0) {
    return {
      ok: false,
      message: `Kategori ini masih dipakai oleh ${usedCount} barang atau supplier aktif. Ubah kategorinya dulu sebelum menghapus.`,
    };
  }

  const { error } = await admin
    .from("central_inventory_categories")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", categoryId)
    .is("deleted_at", null);

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return { ok: true, message: "Kategori Gudang Umum berhasil dihapus." };
}

// --- CRUD Master Barang Gudang Umum ---
const centralIngredientSchema = z.object({
  id: z.string().uuid().optional(),
  sku: z.string().trim().max(40).optional(),
  name: z.string().trim().min(2, "Nama barang minimal 2 karakter.").max(120),
  categoryId: z.string().uuid("Pilih kategori Gudang Umum."),
  unit: unitEnumSchema,
  outletId: z.string().uuid().nullable().optional(),
  initialStock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  maxStock: z.number().min(0).default(0),
  unitCost: z.number().int().min(0, "HPP satuan tidak boleh negatif."),
  purchasePrice: z.number().int().min(0).optional(),
  purchaseDiscount: z.number().int().min(0).optional(),
  shippingCost: z.number().int().min(0).optional(),
  ppnAmount: z.number().int().min(0).optional(),
  sellingPrice: z.number().int().min(0).optional(),
  lossTolerancePercent: z.number().min(0).max(1000).default(0),
  notes: z.string().trim().max(300).optional(),
});

function isMissingPricingColumnError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("purchase_price") ||
    lower.includes("purchase_discount") ||
    lower.includes("shipping_cost") ||
    lower.includes("ppn_amount") ||
    lower.includes("selling_price") ||
    lower.includes("subtotal_amount") ||
    lower.includes("discount_amount") ||
    lower.includes("max_stock") ||
    lower.includes("loss_tolerance_percent") ||
    lower.includes("schema cache")
  );
}

export async function upsertCentralIngredientAction(
  rawInput: z.infer<typeof centralIngredientSchema>
): Promise<ActionResult> {
  const parsed = centralIngredientSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data barang tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();
  const data = parsed.data;

  const { data: catRow } = await admin
    .from("central_inventory_categories")
    .select("id, name")
    .eq("id", data.categoryId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!catRow) {
    return {
      ok: false,
      message: "Kategori Gudang Umum yang dipilih tidak ditemukan.",
    };
  }

  const purchasePrice = data.purchasePrice ?? data.unitCost;
  const purchaseDiscount = data.purchaseDiscount ?? 0;
  const shippingCost = data.shippingCost ?? 0;
  const ppnAmount = data.ppnAmount ?? 0;
  const sellingPrice = data.sellingPrice ?? 0;
  const effectiveUnitCost =
    data.purchasePrice !== undefined
      ? calculateEffectiveUnitHpp({
          purchasePrice,
          purchaseDiscount,
          shippingCost,
          ppnAmount,
        })
      : data.unitCost;

  if (data.id) {
    const { data: prevCentral } = await admin
      .from("central_ingredients")
      .select("id, current_stock")
      .eq("id", data.id)
      .is("deleted_at", null)
      .maybeSingle();

    const nextStockQty = roundStockQty(data.initialStock);
    const prevStockQty = Number(prevCentral?.current_stock ?? 0);

    const baseUpdate = {
      sku: data.sku || null,
      name: data.name,
      category_id: catRow.id,
      category: catRow.name,
      unit: data.unit,
      current_stock: nextStockQty,
      min_stock: roundStockQty(data.minStock),
      unit_cost: effectiveUnitCost,
      notes: data.notes || null,
      updated_by: staff.userId,
    };

    let { error } = await admin
      .from("central_ingredients")
      .update({
        ...baseUpdate,
        purchase_price: purchasePrice,
        purchase_discount: purchaseDiscount,
        shipping_cost: shippingCost,
        ppn_amount: ppnAmount,
        selling_price: sellingPrice,
        max_stock: roundStockQty(data.maxStock),
        loss_tolerance_percent: Number(data.lossTolerancePercent.toFixed(2)),
      })
      .eq("id", data.id)
      .is("deleted_at", null);

    if (error && isMissingPricingColumnError(error.message)) {
      if (
        sellingPrice > 0 ||
        purchaseDiscount > 0 ||
        shippingCost > 0 ||
        ppnAmount > 0 ||
        data.maxStock > 0 ||
        data.lossTolerancePercent > 0
      ) {
        return {
          ok: false,
          message:
            "Kolom Harga Jual, Max Stok, atau Toleransi Rugi (%) belum tersedia di DB. Jalankan migrasi 20261219000027 & 20261222000028 di Supabase terlebih dahulu.",
        };
      }
      const retry = await admin
        .from("central_ingredients")
        .update(baseUpdate)
        .eq("id", data.id)
        .is("deleted_at", null);
      error = retry.error;
    }

    if (error) {
      return { ok: false, message: formatCentralSchemaHint(error.message) };
    }

    if (prevCentral && nextStockQty !== prevStockQty) {
      const delta = computeStockAfterDelta(nextStockQty, -prevStockQty);
      await admin.from("central_stock_movements").insert({
        central_ingredient_id: data.id,
        movement_type: "adjustment",
        qty_delta: delta,
        stock_before: prevStockQty,
        stock_after: nextStockQty,
        unit_cost: effectiveUnitCost,
        total_cost: roundRupiah(Math.abs(delta) * effectiveUnitCost),
        reference_type: "manual_edit",
        reference_no: makeCentralDocNo("EDIT-CTR"),
        notes: "Pembaruan stok saat Edit Barang Gudang Umum",
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    }

    // Sinkronkan 1 Barang = 1 Outlet apabila dropdown Outlet dipilih / diubah
    if (data.outletId !== undefined) {
      const nowIso = new Date().toISOString();
      if (data.outletId === null) {
        await admin
          .from("central_outlet_item_mappings")
          .update({ deleted_at: nowIso, is_active: false })
          .eq("central_ingredient_id", data.id)
          .is("deleted_at", null);
      } else {
        await admin
          .from("central_outlet_item_mappings")
          .update({ deleted_at: nowIso, is_active: false })
          .eq("central_ingredient_id", data.id)
          .neq("outlet_id", data.outletId)
          .is("deleted_at", null);
        await ensureOutletIngredientMappedForCentral({
          admin,
          centralIngredient: {
            id: data.id,
            name: data.name,
            category: catRow.name,
            unit: data.unit,
            min_stock: roundStockQty(data.minStock),
            unit_cost: effectiveUnitCost,
          },
          outletId: data.outletId,
          actorId: staff.userId,
          actorName: staff.fullName,
        });
      }
    }

    revalidateWarehousePaths();
    return {
      ok: true,
      message: `Master barang "${data.name}" berhasil diperbarui.`,
    };
  }

  const safeInitial = roundStockQty(data.initialStock);
  const baseInsert = {
    sku: data.sku || null,
    name: data.name,
    category_id: catRow.id,
    category: catRow.name,
    unit: data.unit,
    current_stock: safeInitial,
    min_stock: roundStockQty(data.minStock),
    unit_cost: effectiveUnitCost,
    notes: data.notes || null,
    is_active: true,
    created_by: staff.userId,
    created_by_name: staff.fullName,
    updated_by: staff.userId,
  };

  let { data: inserted, error } = await admin
    .from("central_ingredients")
    .insert({
      ...baseInsert,
      purchase_price: purchasePrice,
      purchase_discount: purchaseDiscount,
      shipping_cost: shippingCost,
      ppn_amount: ppnAmount,
      selling_price: sellingPrice,
      max_stock: roundStockQty(data.maxStock),
      loss_tolerance_percent: Number(data.lossTolerancePercent.toFixed(2)),
    })
    .select("id")
    .single();

  if (error && isMissingPricingColumnError(error.message)) {
    if (
      sellingPrice > 0 ||
      purchaseDiscount > 0 ||
      shippingCost > 0 ||
      ppnAmount > 0 ||
      data.maxStock > 0 ||
      data.lossTolerancePercent > 0
    ) {
      return {
        ok: false,
        message:
          "Kolom Harga Jual, Max Stok, atau Toleransi Rugi (%) belum tersedia di DB. Jalankan migrasi 20261219000027 & 20261222000028 di Supabase terlebih dahulu.",
      };
    }
    const retry = await admin
      .from("central_ingredients")
      .insert(baseInsert)
      .select("id")
      .single();
    inserted = retry.data;
    error = retry.error;
  }

  if (error || !inserted) {
    return {
      ok: false,
      message: formatCentralSchemaHint(
        error?.message ?? "Gagal menambahkan barang."
      ),
    };
  }

  if (safeInitial > 0) {
    await admin.from("central_stock_movements").insert({
      central_ingredient_id: inserted.id,
      movement_type: "initial_stock",
      qty_delta: safeInitial,
      stock_before: 0,
      stock_after: safeInitial,
      unit_cost: effectiveUnitCost,
      total_cost: roundRupiah(safeInitial * effectiveUnitCost),
      reference_type: "central_ingredient",
      reference_id: String(inserted.id),
      reference_no: makeCentralDocNo("INIT"),
      notes: `Stok awal saat registrasi barang Gudang Umum`,
      created_by: staff.userId,
      created_by_name: staff.fullName,
    });
  }

  if (data.outletId) {
    await ensureOutletIngredientMappedForCentral({
      admin,
      centralIngredient: {
        id: String(inserted.id),
        name: data.name,
        category: catRow.name,
        unit: data.unit,
        min_stock: roundStockQty(data.minStock),
        unit_cost: effectiveUnitCost,
      },
      outletId: data.outletId,
      actorId: staff.userId,
      actorName: staff.fullName,
    });
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `Barang "${data.name}" berhasil ditambahkan ke Gudang Umum.`,
  };
}

export interface CentralImportExcelResult extends ActionResult {
  importedCount?: number;
  updatedCount?: number;
  skippedErrors?: string[];
}

function readExcelCellText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return "";
  if (typeof val === "object" && "result" in val) {
    return String(val.result ?? "").trim();
  }
  if (typeof val === "object" && "text" in val) {
    return String((val as { text?: unknown }).text ?? "").trim();
  }
  return String(val).trim();
}

function readExcelCellNumber(cell: ExcelJS.Cell): number {
  const val = cell.value;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val && typeof val === "object" && "result" in val) {
    const resNum = Number(val.result ?? 0);
    return Number.isFinite(resNum) ? resNum : 0;
  }
  const cleaned = readExcelCellText(cell)
    .replace(/rp/gi, "")
    .replace(/\s+/g, "")
    .replace(/\./g, "")
    .replace(/,/g, ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function importCentralIngredientsFromExcelAction(
  formData: FormData
): Promise<CentralImportExcelResult> {
  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Pilih file Excel (.xlsx) terlebih dahulu." };
  }
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return { ok: false, message: "Format file harus .xlsx sesuai template." };
  }

  const wb = new ExcelJS.Workbook();
  try {
    const arrBuf = await file.arrayBuffer();
    await wb.xlsx.load(arrBuf);
  } catch {
    return {
      ok: false,
      message: "File Excel tidak bisa dibaca. Pastikan memakai template .xlsx resmi.",
    };
  }

  const sheet = wb.worksheets[0];
  if (!sheet) {
    return { ok: false, message: "Sheet data di dalam file Excel kosong." };
  }

  let headerRowIdx = -1;
  const colIndexByKey = new Map<string, number>();

  for (let r = 1; r <= Math.min(15, sheet.rowCount); r += 1) {
    const row = sheet.getRow(r);
    const values: string[] = [];
    for (let c = 1; c <= sheet.columnCount; c += 1) {
      values.push(readExcelCellText(row.getCell(c)).toLowerCase());
    }
    if (values.some((v) => v.includes("nama barang"))) {
      headerRowIdx = r;
      values.forEach((v, idx) => {
        const colNum = idx + 1;
        if (v.includes("sku")) colIndexByKey.set("sku", colNum);
        else if (v.includes("nama barang")) colIndexByKey.set("name", colNum);
        else if (v.includes("kategori")) colIndexByKey.set("category", colNum);
        else if (v.includes("satuan")) colIndexByKey.set("unit", colNum);
        else if (v.includes("outlet")) colIndexByKey.set("outlet", colNum);
        else if (v.includes("stok pusat")) colIndexByKey.set("stock", colNum);
        else if (v.includes("min stok")) colIndexByKey.set("min_stock", colNum);
        else if (v.includes("max stok")) colIndexByKey.set("max_stock", colNum);
        else if (v.includes("harga beli")) colIndexByKey.set("purchase_price", colNum);
        else if (v.includes("diskon")) colIndexByKey.set("discount", colNum);
        else if (v.includes("ongkir")) colIndexByKey.set("shipping", colNum);
        else if (v.includes("ppn")) colIndexByKey.set("ppn", colNum);
        else if (v.includes("harga jual")) colIndexByKey.set("selling_price", colNum);
        else if (v.includes("toleransi")) colIndexByKey.set("tolerance", colNum);
        else if (v.includes("catatan")) colIndexByKey.set("notes", colNum);
      });
      break;
    }
  }

  if (headerRowIdx < 1 || !colIndexByKey.has("name") || !colIndexByKey.has("category") || !colIndexByKey.has("unit")) {
    return {
      ok: false,
      message:
        "Header kolom Template Excel tidak dikenali. Download Template (.xlsx) terlebih dahulu lalu isi sesuai kolomnya.",
    };
  }

  const admin = createSupabaseAdminClient();
  const [catsRes, outletsRes, existingCentralRes, existingMapsRes] =
    await Promise.all([
      admin
        .from("central_inventory_categories")
        .select("id, name")
        .is("deleted_at", null)
        .eq("is_active", true),
      admin
        .from("outlets")
        .select("id, name")
        .is("deleted_at", null),
      admin
        .from("central_ingredients")
        .select("id, sku, name, unit, current_stock")
        .is("deleted_at", null),
      admin
        .from("central_outlet_item_mappings")
        .select("central_ingredient_id, outlet_id")
        .is("deleted_at", null)
        .eq("is_active", true),
    ]);

  const categoryByName = new Map(
    (catsRes.data ?? []).map((c) => [
      String(c.name).trim().toLowerCase(),
      { id: String(c.id), name: String(c.name) },
    ])
  );
  const outletByName = new Map(
    (outletsRes.data ?? []).map((o) => [
      String(o.name).trim().toLowerCase(),
      { id: String(o.id), name: String(o.name) },
    ])
  );
  const mappedOutletByCentralId = new Map<string, string>();
  for (const m of existingMapsRes.data ?? []) {
    if (!mappedOutletByCentralId.has(String(m.central_ingredient_id))) {
      mappedOutletByCentralId.set(
        String(m.central_ingredient_id),
        String(m.outlet_id)
      );
    }
  }

  const existingByKey = new Map<string, { id: string; current_stock: number }>();
  const existingBySku = new Map<string, { id: string; current_stock: number }>();
  for (const row of existingCentralRes.data ?? []) {
    const oId = mappedOutletByCentralId.get(String(row.id)) ?? "UNMAPPED";
    const key = `${String(row.name).trim().toLowerCase()}::${String(row.unit).trim().toLowerCase()}::${oId}`;
    existingByKey.set(key, {
      id: String(row.id),
      current_stock: Number(row.current_stock ?? 0),
    });
    if (row.sku) {
      existingBySku.set(String(row.sku).trim().toLowerCase(), {
        id: String(row.id),
        current_stock: Number(row.current_stock ?? 0),
      });
    }
  }

  let importedCount = 0;
  let updatedCount = 0;
  const skippedErrors: string[] = [];

  for (let r = headerRowIdx + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const name = readExcelCellText(row.getCell(colIndexByKey.get("name")!));
    if (!name) continue;

    const sku = colIndexByKey.has("sku")
      ? readExcelCellText(row.getCell(colIndexByKey.get("sku")!))
      : "";
    const catNameRaw = readExcelCellText(
      row.getCell(colIndexByKey.get("category")!)
    );
    const unitRaw = readExcelCellText(
      row.getCell(colIndexByKey.get("unit")!)
    ).toLowerCase();
    const outletRaw = colIndexByKey.has("outlet")
      ? readExcelCellText(row.getCell(colIndexByKey.get("outlet")!))
      : "";

    const catRow = categoryByName.get(catNameRaw.toLowerCase());
    if (!catRow) {
      skippedErrors.push(
        `Baris ${r} (${name}): Kategori "${catNameRaw || "-"}" tidak ditemukan di Master Kategori Umum.`
      );
      continue;
    }

    const parsedUnit = unitEnumSchema.safeParse(unitRaw);
    if (!parsedUnit.success) {
      skippedErrors.push(
        `Baris ${r} (${name}): Satuan "${unitRaw || "-"}" tidak valid.`
      );
      continue;
    }

    let resolvedOutletId: string | null = null;
    if (
      outletRaw &&
      outletRaw !== "-" &&
      !outletRaw.toLowerCase().includes("belum dipetakan")
    ) {
      const outletFound = outletByName.get(outletRaw.toLowerCase());
      if (!outletFound) {
        skippedErrors.push(
          `Baris ${r} (${name}): Outlet "${outletRaw}" tidak ditemukan.`
        );
        continue;
      }
      resolvedOutletId = outletFound.id;
    }

    const initialStock = roundStockQty(
      Math.max(
        0,
        colIndexByKey.has("stock")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("stock")!))
          : 0
      )
    );
    const minStock = roundStockQty(
      Math.max(
        0,
        colIndexByKey.has("min_stock")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("min_stock")!))
          : 0
      )
    );
    const maxStock = roundStockQty(
      Math.max(
        0,
        colIndexByKey.has("max_stock")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("max_stock")!))
          : 0
      )
    );
    const purchasePrice = Math.max(
      0,
      Math.round(
        colIndexByKey.has("purchase_price")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("purchase_price")!))
          : 0
      )
    );
    const purchaseDiscount = Math.max(
      0,
      Math.round(
        colIndexByKey.has("discount")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("discount")!))
          : 0
      )
    );
    const shippingCost = Math.max(
      0,
      Math.round(
        colIndexByKey.has("shipping")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("shipping")!))
          : 0
      )
    );
    const ppnAmount = Math.max(
      0,
      Math.round(
        colIndexByKey.has("ppn")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("ppn")!))
          : 0
      )
    );
    const sellingPrice = Math.max(
      0,
      Math.round(
        colIndexByKey.has("selling_price")
          ? readExcelCellNumber(row.getCell(colIndexByKey.get("selling_price")!))
          : 0
      )
    );
    const toleranceRaw = colIndexByKey.has("tolerance")
      ? readExcelCellNumber(row.getCell(colIndexByKey.get("tolerance")!))
      : 0;
    const lossTolerancePercent = Math.max(
      0,
      Math.min(1000, Number(toleranceRaw.toFixed(2)))
    );
    const notesRaw = colIndexByKey.has("notes")
      ? readExcelCellText(row.getCell(colIndexByKey.get("notes")!))
      : "";
    const notes = notesRaw === "-" ? null : notesRaw || null;

    const effectiveUnitCost = calculateEffectiveUnitHpp({
      purchasePrice,
      purchaseDiscount,
      shippingCost,
      ppnAmount,
    });

    const matchByKey = existingByKey.get(
      `${name.toLowerCase()}::${parsedUnit.data.toLowerCase()}::${resolvedOutletId ?? "UNMAPPED"}`
    );
    const matchBySku = sku ? existingBySku.get(sku.toLowerCase()) : undefined;
    const targetMatch = matchBySku ?? matchByKey;

    if (targetMatch) {
      const { error: updErr } = await admin
        .from("central_ingredients")
        .update({
          sku: sku || null,
          name,
          category_id: catRow.id,
          category: catRow.name,
          unit: parsedUnit.data,
          current_stock: initialStock,
          min_stock: minStock,
          max_stock: maxStock,
          unit_cost: effectiveUnitCost,
          purchase_price: purchasePrice,
          purchase_discount: purchaseDiscount,
          shipping_cost: shippingCost,
          ppn_amount: ppnAmount,
          selling_price: sellingPrice,
          loss_tolerance_percent: lossTolerancePercent,
          notes,
          updated_by: staff.userId,
        })
        .eq("id", targetMatch.id);

      if (updErr) {
        skippedErrors.push(`Baris ${r} (${name}): ${updErr.message}`);
        continue;
      }

      if (resolvedOutletId) {
        const nowIso = new Date().toISOString();
        await admin
          .from("central_outlet_item_mappings")
          .update({ deleted_at: nowIso, is_active: false })
          .eq("central_ingredient_id", targetMatch.id)
          .neq("outlet_id", resolvedOutletId)
          .is("deleted_at", null);
        await ensureOutletIngredientMappedForCentral({
          admin,
          centralIngredient: {
            id: targetMatch.id,
            name,
            category: catRow.name,
            unit: parsedUnit.data,
            min_stock: minStock,
            unit_cost: effectiveUnitCost,
          },
          outletId: resolvedOutletId,
          actorId: staff.userId,
          actorName: staff.fullName,
        });
      }

      if (initialStock !== targetMatch.current_stock) {
        const delta = computeStockAfterDelta(
          initialStock,
          -targetMatch.current_stock
        );
        await admin.from("central_stock_movements").insert({
          central_ingredient_id: targetMatch.id,
          movement_type: "adjustment",
          qty_delta: delta,
          stock_before: targetMatch.current_stock,
          stock_after: initialStock,
          unit_cost: effectiveUnitCost,
          total_cost: roundRupiah(Math.abs(delta) * effectiveUnitCost),
          reference_type: "import_excel",
          reference_no: makeCentralDocNo("IMP-CTR"),
          notes: "Pembaruan data melalui Import Excel Gudang Umum",
          created_by: staff.userId,
          created_by_name: staff.fullName,
        });
      }

      updatedCount += 1;
    } else {
      const { data: inserted, error: insErr } = await admin
        .from("central_ingredients")
        .insert({
          sku: sku || null,
          name,
          category_id: catRow.id,
          category: catRow.name,
          unit: parsedUnit.data,
          current_stock: initialStock,
          min_stock: minStock,
          max_stock: maxStock,
          unit_cost: effectiveUnitCost,
          purchase_price: purchasePrice,
          purchase_discount: purchaseDiscount,
          shipping_cost: shippingCost,
          ppn_amount: ppnAmount,
          selling_price: sellingPrice,
          loss_tolerance_percent: lossTolerancePercent,
          notes,
          is_active: true,
          created_by: staff.userId,
          created_by_name: staff.fullName,
          updated_by: staff.userId,
        })
        .select("id")
        .single();

      if (insErr || !inserted) {
        skippedErrors.push(
          `Baris ${r} (${name}): ${insErr?.message ?? "Gagal menyimpan barang."}`
        );
        continue;
      }

      if (initialStock > 0) {
        await admin.from("central_stock_movements").insert({
          central_ingredient_id: String(inserted.id),
          movement_type: "initial_stock",
          qty_delta: initialStock,
          stock_before: 0,
          stock_after: initialStock,
          unit_cost: effectiveUnitCost,
          total_cost: roundRupiah(initialStock * effectiveUnitCost),
          reference_type: "import_excel",
          reference_id: String(inserted.id),
          reference_no: makeCentralDocNo("IMP-CTR"),
          notes: "Stok awal via Import Excel Master Barang",
          created_by: staff.userId,
          created_by_name: staff.fullName,
        });
      }

      if (resolvedOutletId) {
        await ensureOutletIngredientMappedForCentral({
          admin,
          centralIngredient: {
            id: String(inserted.id),
            name,
            category: catRow.name,
            unit: parsedUnit.data,
            min_stock: minStock,
            unit_cost: effectiveUnitCost,
          },
          outletId: resolvedOutletId,
          actorId: staff.userId,
          actorName: staff.fullName,
        });
      }

      existingByKey.set(
        `${name.toLowerCase()}::${parsedUnit.data.toLowerCase()}::${resolvedOutletId ?? "UNMAPPED"}`,
        { id: String(inserted.id), current_stock: initialStock }
      );
      if (sku) {
        existingBySku.set(sku.toLowerCase(), {
          id: String(inserted.id),
          current_stock: initialStock,
        });
      }
      importedCount += 1;
    }
  }

  revalidateWarehousePaths();

  if (importedCount === 0 && updatedCount === 0) {
    return {
      ok: false,
      message:
        skippedErrors[0] ?? "Tidak ada baris data valid yang dapat diimpor.",
      importedCount,
      updatedCount,
      skippedErrors,
    };
  }

  return {
    ok: true,
    message: `Import selesai: ${importedCount} barang baru ditambahkan, ${updatedCount} barang diperbarui${
      skippedErrors.length > 0 ? `, ${skippedErrors.length} baris dilewati.` : "."
    }`,
    importedCount,
    updatedCount,
    skippedErrors,
  };
}

const saveCentralMinStocksSchema = z.object({
  updates: z
    .array(
      z.object({
        centralIngredientId: z.string().uuid("ID barang pusat tidak valid."),
        minStock: z.number().min(0, "Minimal stok tidak boleh negatif."),
        maxStock: z.number().min(0, "Maksimal stok tidak boleh negatif.").optional(),
      })
    )
    .min(1, "Minimal 1 baris harus diubah."),
});

export async function saveCentralMinStocksAction(
  rawInput: z.infer<typeof saveCentralMinStocksSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(
    ["owner", "warehouse"],
    "gudang_min_stock"
  );
  const parsed = saveCentralMinStocksSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data minimal stok tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  for (const row of parsed.data.updates) {
    const updatePayload: Record<string, unknown> = {
      min_stock: roundStockQty(row.minStock),
      updated_by: staff.userId,
      updated_at: nowIso,
    };
    if (row.maxStock !== undefined) {
      updatePayload.max_stock = roundStockQty(row.maxStock);
    }

    const { error } = await admin
      .from("central_ingredients")
      .update(updatePayload)
      .eq("id", row.centralIngredientId)
      .is("deleted_at", null);

    if (error) {
      return { ok: false, message: formatCentralSchemaHint(error.message) };
    }
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message:
      parsed.data.updates.length === 1
        ? "Minimal stok Gudang Umum berhasil diperbarui."
        : `${parsed.data.updates.length} minimal stok Gudang Umum berhasil diperbarui.`,
  };
}

const adjustCentralStockSchema = z.object({
  centralIngredientId: z.string().uuid("Barang tidak valid."),
  direction: z.enum(["in", "out"]),
  qty: z.number().positive("Jumlah harus lebih dari 0."),
  unitCost: z.number().int().min(0).optional(),
  reason: z.string().trim().min(3, "Alasan penyesuaian wajib diisi.").max(250),
});

export async function adjustCentralStockManualAction(
  rawInput: z.infer<typeof adjustCentralStockSchema>
): Promise<ActionResult> {
  const parsed = adjustCentralStockSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Input tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();
  const { centralIngredientId, direction, qty, unitCost, reason } = parsed.data;

  const { data: ing } = await admin
    .from("central_ingredients")
    .select("*")
    .eq("id", centralIngredientId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!ing) {
    return { ok: false, message: "Barang Gudang Umum tidak ditemukan." };
  }

  const stockBefore = Number(ing.current_stock ?? 0);
  const delta = direction === "in" ? roundStockQty(qty) : -roundStockQty(qty);
  const stockAfter = computeStockAfterDelta(stockBefore, delta);

  if (stockAfter < 0) {
    return {
      ok: false,
      message: `Stok Gudang Umum tidak mencukupi (tersedia ${stockBefore} ${ing.unit}).`,
    };
  }

  const effectiveCost = unitCost ?? Number(ing.unit_cost ?? 0);
  const nextUnitCost =
    direction === "in"
      ? calculateWeightedAverageUnitCost({
          existingQty: stockBefore,
          existingUnitCost: Number(ing.unit_cost ?? 0),
          incomingQty: qty,
          incomingUnitCost: effectiveCost,
        })
      : Number(ing.unit_cost ?? 0);

  const { error: updErr } = await admin
    .from("central_ingredients")
    .update({
      current_stock: stockAfter,
      unit_cost: nextUnitCost,
      updated_by: staff.userId,
    })
    .eq("id", centralIngredientId);

  if (updErr) {
    return { ok: false, message: updErr.message };
  }

  await admin.from("central_stock_movements").insert({
    central_ingredient_id: centralIngredientId,
    movement_type: "manual_adjustment",
    qty_delta: delta,
    stock_before: stockBefore,
    stock_after: stockAfter,
    unit_cost: effectiveCost,
    total_cost: roundRupiah(Math.abs(delta) * effectiveCost),
    reference_type: "manual_adjustment",
    reference_id: centralIngredientId,
    reference_no: makeCentralDocNo("ADJ-CTR"),
    notes: `${direction === "in" ? "Masuk Manual" : "Keluar Manual"}: ${reason}`,
    created_by: staff.userId,
    created_by_name: staff.fullName,
  });

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `Stok "${ing.name}" berhasil disesuaikan menjadi ${stockAfter} ${ing.unit}.`,
  };
}

export async function deleteCentralIngredientAction(
  centralIngredientId: string
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(centralIngredientId).success) {
    return { ok: false, message: "ID barang tidak valid." };
  }
  await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();

  const { error } = await admin
    .from("central_ingredients")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", centralIngredientId)
    .is("deleted_at", null);

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  await admin
    .from("central_outlet_item_mappings")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("central_ingredient_id", centralIngredientId)
    .is("deleted_at", null);

  revalidateWarehousePaths();
  return { ok: true, message: "Barang Gudang Umum dinonaktifkan." };
}

// --- Pemetaan Barang Gudang Umum -> Outlet (1 Barang = 1 Outlet) ---
const mapItemToOutletsSchema = z.object({
  centralIngredientId: z.string().uuid("Barang Gudang Umum tidak valid."),
  outletIds: z
    .array(z.string().uuid())
    .max(1, "Aturan Gudang Umum: 1 Barang hanya dapat dipetakan ke maksimal 1 Outlet."),
});

export async function ensureOutletIngredientMappedForCentral(params: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  centralIngredient: {
    id: string;
    name: string;
    category: string;
    unit: string;
    min_stock: number;
    unit_cost: number;
  };
  outletId: string;
  actorId: string;
  actorName: string;
}): Promise<{ outletIngredientId: string; createdNew: boolean }> {
  const { admin, centralIngredient, outletId, actorId, actorName } = params;

  const { data: existingMap } = await admin
    .from("central_outlet_item_mappings")
    .select("id, outlet_ingredient_id")
    .eq("central_ingredient_id", centralIngredient.id)
    .eq("outlet_id", outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (existingMap?.outlet_ingredient_id) {
    return {
      outletIngredientId: String(existingMap.outlet_ingredient_id),
      createdNew: false,
    };
  }

  // Cek apakah centralIngredient ini sudah memiliki pemetaan eksklusif ke outlet lain
  const { data: otherMap } = await admin
    .from("central_outlet_item_mappings")
    .select("id")
    .eq("central_ingredient_id", centralIngredient.id)
    .neq("outlet_id", outletId)
    .is("deleted_at", null)
    .maybeSingle();

  // Cari apakah outlet sudah punya bahan baku aktif dengan nama & satuan sama
  const { data: outletIngs } = await admin
    .from("ingredients")
    .select("id, name, unit")
    .eq("outlet_id", outletId)
    .is("deleted_at", null);

  const matched = (outletIngs ?? []).find(
    (ing) =>
      String(ing.name).trim().toLowerCase() ===
        centralIngredient.name.trim().toLowerCase() &&
      String(ing.unit).trim().toLowerCase() ===
        centralIngredient.unit.trim().toLowerCase()
  );

  let outletIngredientId = matched ? String(matched.id) : "";
  let createdNew = false;

  if (!outletIngredientId) {
    const { data: createdIng, error: insIngErr } = await admin
      .from("ingredients")
      .insert({
        outlet_id: outletId,
        name: centralIngredient.name,
        category: centralIngredient.category || "Bahan Umum",
        unit: centralIngredient.unit,
        current_stock: 0,
        min_stock: Number(centralIngredient.min_stock ?? 0),
        unit_cost: Number(centralIngredient.unit_cost ?? 0),
        storage_stock: { gudang: 0, dapur: 0, bar: 0 },
        is_active: true,
      })
      .select("id")
      .single();

    if (insIngErr || !createdIng) {
      throw new Error(
        insIngErr?.message ??
          "Gagal membuat bahan baku baru di outlet target pemetaan."
      );
    }
    outletIngredientId = String(createdIng.id);
    createdNew = true;
  }

  // Pastikan kategori umum juga terdaftar di inventory_categories outlet agar dropdown sinkron
  await admin
    .from("inventory_categories")
    .upsert(
      {
        outlet_id: outletId,
        scope: "ingredient",
        name: centralIngredient.category || "Bahan Umum",
        sort_order: 20,
        is_active: true,
      },
      { onConflict: "outlet_id,scope,lower(trim(name))", ignoreDuplicates: true }
    )
    .select("id");

  // Hanya buat pemetaan jika barang pusat belum dipetakan ke outlet lain (1 barang = 1 outlet)
  if (!otherMap) {
    await admin.from("central_outlet_item_mappings").insert({
      central_ingredient_id: centralIngredient.id,
      outlet_id: outletId,
      outlet_ingredient_id: outletIngredientId,
      is_active: true,
      mapped_by: actorId,
      mapped_by_name: actorName,
    });
  }

  return { outletIngredientId, createdNew };
}

export async function assignCentralItemToOutletsAction(
  rawInput: z.infer<typeof mapItemToOutletsSchema>
): Promise<ActionResult> {
  const parsed = mapItemToOutletsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data pemetaan tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();
  const { centralIngredientId, outletIds } = parsed.data;
  const targetOutletId = outletIds[0] ?? null;

  const { data: centralIng } = await admin
    .from("central_ingredients")
    .select("id, name, category, unit, min_stock, unit_cost")
    .eq("id", centralIngredientId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!centralIng) {
    return { ok: false, message: "Barang Gudang Umum tidak ditemukan." };
  }

  const nowIso = new Date().toISOString();
  if (!targetOutletId) {
    await admin
      .from("central_outlet_item_mappings")
      .update({ deleted_at: nowIso, is_active: false })
      .eq("central_ingredient_id", centralIngredientId)
      .is("deleted_at", null);
    revalidateWarehousePaths();
    return {
      ok: true,
      message: `Pemetaan outlet untuk "${centralIng.name}" telah dilepas.`,
    };
  }

  // Nonaktifkan pemetaan outlet lain agar selalu tepat 1 barang = 1 outlet
  await admin
    .from("central_outlet_item_mappings")
    .update({ deleted_at: nowIso, is_active: false })
    .eq("central_ingredient_id", centralIngredientId)
    .neq("outlet_id", targetOutletId)
    .is("deleted_at", null);

  let createdOutletItems = 0;
  try {
    const res = await ensureOutletIngredientMappedForCentral({
      admin,
      centralIngredient: {
        id: String(centralIng.id),
        name: String(centralIng.name),
        category: String(centralIng.category),
        unit: String(centralIng.unit),
        min_stock: Number(centralIng.min_stock ?? 0),
        unit_cost: Number(centralIng.unit_cost ?? 0),
      },
      outletId: targetOutletId,
      actorId: staff.userId,
      actorName: staff.fullName,
    });
    if (res.createdNew) createdOutletItems += 1;
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error ? err.message : "Gagal memetakan barang ke outlet.",
    };
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `Barang "${centralIng.name}" berhasil dipetakan ke 1 outlet tujuan (${createdOutletItems} item baru dibuat di gudang outlet).`,
  };
}

export async function removeCentralOutletMappingAction(
  mappingId: string
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(mappingId).success) {
    return { ok: false, message: "ID pemetaan tidak valid." };
  }

  await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();

  const { error } = await admin
    .from("central_outlet_item_mappings")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", mappingId)
    .is("deleted_at", null);

  if (error) {
    return { ok: false, message: error.message };
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: "Pemetaan barang ke outlet berhasil dilepas (stok existing outlet tetap aman).",
  };
}

// ============================================================================
// 2. MASTER SUPPLIER UMUM (KATEGORI UMUM + JENIS BAYAR & TEMPO) & PO PUSAT
// ============================================================================

export interface CentralSupplierAndPoData {
  schemaReady: boolean;
  schemaMessage?: string;
  activeStartDate: string;
  activeEndDate: string;
  categories: CentralInventoryCategoryRow[];
  suppliers: CentralSupplierRow[];
  purchaseOrders: CentralPurchaseOrderRow[];
  ingredients: CentralIngredientRow[];
}

export async function getCentralSuppliersAndPosData(params?: {
  scope?: "suppliers" | "po";
  startDate?: string;
  endDate?: string;
  showAllDates?: boolean;
}): Promise<CentralSupplierAndPoData> {
  const requiredPerm =
    params?.scope === "po"
      ? "gudang_po"
      : params?.scope === "suppliers"
        ? "gudang_supplier"
        : "gudang_umum";
  await requireStaffRole(["owner", "warehouse"], requiredPerm);
  const admin = createSupabaseAdminClient();

  const todayWib = toWibDateString();
  const useAllDates = params?.showAllDates === true;
  const activeStartDate = params?.startDate || todayWib;
  const activeEndDate = params?.endDate || activeStartDate;

  let poQuery = admin
    .from("central_purchase_orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (!useAllDates) {
    poQuery = poQuery
      .gte("order_date", activeStartDate)
      .lte("order_date", activeEndDate);
  }

  const needSuppliersOnly = params?.scope === "suppliers";
  const needPoOnly = params?.scope === "po";
  const emptyListRes = Promise.resolve({ data: [], error: null });

  const [catRes, supRes, poRes, ingRes] = await Promise.all([
    !needPoOnly
      ? admin
          .from("central_inventory_categories")
          .select("id, name")
          .is("deleted_at", null)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
      : emptyListRes,
    admin
      .from("central_suppliers")
      .select("*")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    !needSuppliersOnly ? poQuery : emptyListRes,
    !needSuppliersOnly
      ? admin
          .from("central_ingredients")
          .select("id, name, unit, unit_cost")
          .is("deleted_at", null)
          .eq("is_active", true)
          .order("name", { ascending: true })
      : emptyListRes,
  ]);

  const errMsg =
    catRes.error?.message ||
    supRes.error?.message ||
    poRes.error?.message ||
    ingRes.error?.message;

  if (errMsg && isMissingCentralSchemaError(errMsg)) {
    return {
      schemaReady: false,
      schemaMessage: formatCentralSchemaHint(errMsg),
      activeStartDate,
      activeEndDate,
      categories: [],
      suppliers: [],
      purchaseOrders: [],
      ingredients: [],
    };
  }

  return {
    schemaReady: true,
    activeStartDate,
    activeEndDate,
    categories: (catRes.data ?? []) as CentralInventoryCategoryRow[],
    suppliers: (supRes.data ?? []) as CentralSupplierRow[],
    purchaseOrders: (poRes.data ?? []) as CentralPurchaseOrderRow[],
    ingredients: (ingRes.data ?? []) as CentralIngredientRow[],
  };
}

const centralSupplierSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nama supplier minimal 2 karakter.").max(120),
  categoryId: z.string().uuid("Pilih kategori dari Master Kategori Gudang Umum."),
  contact: z.string().trim().min(2, "Kontak wajib diisi.").max(80),
  address: z.string().trim().max(250).default("-"),
  bankAccount: z.string().trim().max(120).optional(),
  paymentType: z.string().trim().min(2, "Pilih jenis pembayaran.").max(40),
  defaultTempoDays: z.number().int().min(0).max(365).default(0),
  tempoDueNotes: z.string().trim().max(200).optional(),
  rating: z.number().int().min(1).max(5).default(5),
});

export async function upsertCentralSupplierAction(
  rawInput: z.infer<typeof centralSupplierSchema>
): Promise<ActionResult> {
  const parsed = centralSupplierSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data supplier tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_umum");
  const admin = createSupabaseAdminClient();
  const data = parsed.data;

  const { data: catRow } = await admin
    .from("central_inventory_categories")
    .select("id, name")
    .eq("id", data.categoryId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!catRow) {
    return {
      ok: false,
      message: "Kategori supplier tidak ditemukan pada Master Kategori Gudang Umum.",
    };
  }

  const tempoDays = isImmediateSettlementPaymentType(data.paymentType)
    ? 0
    : data.defaultTempoDays;

  if (data.id) {
    const { error } = await admin
      .from("central_suppliers")
      .update({
        name: data.name,
        category_id: catRow.id,
        category: catRow.name,
        contact: data.contact,
        address: data.address || "-",
        bank_account: data.bankAccount || null,
        payment_type: data.paymentType,
        default_tempo_days: tempoDays,
        tempo_due_notes: data.tempoDueNotes || null,
        rating: data.rating,
      })
      .eq("id", data.id)
      .is("deleted_at", null);

    if (error) {
      return { ok: false, message: formatCentralSchemaHint(error.message) };
    }

    revalidateWarehousePaths();
    return { ok: true, message: `Supplier "${data.name}" berhasil diperbarui.` };
  }

  const { error } = await admin.from("central_suppliers").insert({
    name: data.name,
    category_id: catRow.id,
    category: catRow.name,
    contact: data.contact,
    address: data.address || "-",
    bank_account: data.bankAccount || null,
    payment_type: data.paymentType,
    default_tempo_days: tempoDays,
    tempo_due_notes: data.tempoDueNotes || null,
    rating: data.rating,
    payable_balance: 0,
    is_active: true,
    created_by: staff.userId,
    created_by_name: staff.fullName,
  });

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `Supplier "${data.name}" ditambahkan ke Master Supplier Umum.`,
  };
}

export async function deleteCentralSupplierAction(
  supplierId: string
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(supplierId).success) {
    return { ok: false, message: "ID supplier tidak valid." };
  }
  await requireStaffRole(["owner", "warehouse"], "gudang_supplier");
  const admin = createSupabaseAdminClient();

  const { error } = await admin
    .from("central_suppliers")
    .update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq("id", supplierId)
    .is("deleted_at", null);

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return { ok: true, message: "Supplier berhasil dinonaktifkan." };
}

const createCentralPoSchema = z.object({
  supplierId: z.string().uuid("Pilih supplier."),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid."),
  paymentType: z.string().trim().min(2).max(40),
  tempoDays: z.number().int().min(0).max(365).default(0),
  dueDate: z.string().optional().nullable(),
  discountAmount: z.number().int().min(0).default(0),
  shippingCost: z.number().int().min(0).default(0),
  ppnAmount: z.number().int().min(0).default(0),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        qty: z.number().positive(),
        unitCost: z.number().int().min(0),
      })
    )
    .min(1, "Minimal tambahkan 1 item pada PO."),
});

export async function createCentralPurchaseOrderAction(
  rawInput: z.infer<typeof createCentralPoSchema>
): Promise<ActionResult> {
  const parsed = createCentralPoSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data PO tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_po");
  const admin = createSupabaseAdminClient();
  const data = parsed.data;

  const [{ data: sup }, { data: ings }] = await Promise.all([
    admin
      .from("central_suppliers")
      .select("id, name, payment_type, default_tempo_days")
      .eq("id", data.supplierId)
      .is("deleted_at", null)
      .maybeSingle(),
    admin
      .from("central_ingredients")
      .select("id, name, unit")
      .in(
        "id",
        data.items.map((i) => i.ingredientId)
      )
      .is("deleted_at", null),
  ]);

  if (!sup) {
    return { ok: false, message: "Supplier tidak ditemukan." };
  }

  const ingMap = new Map(
    (ings ?? []).map((i) => [
      String(i.id),
      { name: String(i.name), unit: String(i.unit) },
    ])
  );

  const itemsJson: PurchaseOrderItemJson[] = [];
  let itemsSubtotal = 0;

  for (const item of data.items) {
    const ing = ingMap.get(item.ingredientId);
    if (!ing) {
      return { ok: false, message: "Salah satu barang tidak ditemukan." };
    }
    const subtotal = roundRupiah(item.qty * item.unitCost);
    itemsSubtotal += subtotal;
    itemsJson.push({
      ingredient_id: item.ingredientId,
      ingredient_name: ing.name,
      qty: roundStockQty(item.qty),
      unit: ing.unit,
      unit_cost: item.unitCost,
      subtotal,
    });
  }

  const poTotals = calculatePurchaseOrderTotals({
    subtotalAmount: itemsSubtotal,
    discountAmount: data.discountAmount,
    shippingCost: data.shippingCost,
    ppnAmount: data.ppnAmount,
  });

  const immediate = isImmediateSettlementPaymentType(data.paymentType);
  const resolvedDueDate = immediate
    ? data.orderDate
    : data.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(data.dueDate)
      ? data.dueDate
      : computeDefaultDueDateWib(data.orderDate, data.tempoDays);

  const poNo = makeCentralDocNo("PO-CTR", data.orderDate);
  const summary = itemsJson
    .map((i) => `${i.ingredient_name} (${i.qty} ${i.unit})`)
    .join(", ");

  const basePoPayload = {
    po_no: poNo,
    supplier_id: sup.id,
    supplier_name_snapshot: sup.name,
    order_date: data.orderDate,
    payment_type: data.paymentType,
    tempo_days: immediate ? 0 : data.tempoDays,
    due_date: resolvedDueDate || null,
    status: "pending",
    items_summary: summary,
    items_json: itemsJson,
    total_amount: poTotals.totalAmount,
    paid_amount: 0,
    notes: data.notes || null,
    created_by: staff.userId,
    created_by_name: staff.fullName,
  };

  let { error } = await admin.from("central_purchase_orders").insert({
    ...basePoPayload,
    subtotal_amount: poTotals.subtotalAmount,
    discount_amount: poTotals.discountAmount,
    shipping_cost: poTotals.shippingCost,
    ppn_amount: poTotals.ppnAmount,
  });

  if (error && isMissingPricingColumnError(error.message)) {
    const retry = await admin.from("central_purchase_orders").insert(basePoPayload);
    error = retry.error;
  }

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return { ok: true, message: `PO Gudang Umum ${poNo} berhasil dibuat.` };
}

export async function receiveCentralPurchaseOrderAction(
  poId: string
): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(poId).success) {
    return { ok: false, message: "ID PO tidak valid." };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_po");
  const admin = createSupabaseAdminClient();

  const { data: po } = await admin
    .from("central_purchase_orders")
    .select("*")
    .eq("id", poId)
    .maybeSingle();

  if (!po) {
    return { ok: false, message: "PO Gudang Umum tidak ditemukan." };
  }
  if (po.status !== "pending" && po.status !== "dikirim") {
    return { ok: false, message: "PO ini sudah diproses sebelumnya." };
  }

  const immediate = isImmediateSettlementPaymentType(String(po.payment_type));
  const nextStatus = immediate ? "lunas" : "diterima";
  const nowIso = new Date().toISOString();

  const { data: lockedPo, error: lockErr } = await admin
    .from("central_purchase_orders")
    .update({
      status: nextStatus,
      paid_amount: immediate ? Number(po.total_amount) : Number(po.paid_amount ?? 0),
      received_by: staff.userId,
      received_by_name: staff.fullName,
      received_at: nowIso,
      paid_at: immediate ? nowIso : null,
    })
    .eq("id", poId)
    .in("status", ["pending", "dikirim"])
    .select("id")
    .maybeSingle();

  if (lockErr || !lockedPo) {
    return {
      ok: false,
      message: lockErr?.message ?? "PO sudah diterima oleh pengguna lain.",
    };
  }

  const items = (po.items_json ?? []) as PurchaseOrderItemJson[];
  const itemIds = Array.from(new Set(items.map((i) => i.ingredient_id)));
  const landedUnitCostMap = allocatePoItemLandedUnitCosts(
    items.map((i) => ({
      ingredientId: i.ingredient_id,
      qty: Number(i.qty ?? 0),
      subtotal: Number(i.subtotal ?? 0),
      unitCost: Number(i.unit_cost ?? 0),
    })),
    {
      discountAmount: Number(po.discount_amount ?? 0),
      shippingCost: Number(po.shipping_cost ?? 0),
      ppnAmount: Number(po.ppn_amount ?? 0),
    }
  );

  const { data: dbIngs } =
    itemIds.length > 0
      ? await admin
          .from("central_ingredients")
          .select("id, current_stock, unit_cost")
          .in("id", itemIds)
      : { data: [] };

  const ingStateMap = new Map(
    (dbIngs ?? []).map((ing) => [
      String(ing.id),
      {
        current_stock: Number(ing.current_stock ?? 0),
        unit_cost: Number(ing.unit_cost ?? 0),
      },
    ])
  );

  const movementInserts: Array<Record<string, unknown>> = [];
  const ingUpdatePromises: Array<PromiseLike<unknown>> = [];
  const totalSubtotal = items.reduce(
    (s, it) => s + Math.max(0, Number(it.subtotal ?? 0)),
    0
  );

  for (const item of items) {
    const ingState = ingStateMap.get(item.ingredient_id);
    if (!ingState) continue;

    const stockBefore = ingState.current_stock;
    const qty = roundStockQty(Number(item.qty ?? 0));
    const stockAfter = computeStockAfterDelta(stockBefore, qty);
    const effectiveIncomingCost =
      landedUnitCostMap.get(item.ingredient_id) ?? Number(item.unit_cost ?? 0);
    const newUnitCost = calculateWeightedAverageUnitCost({
      existingQty: stockBefore,
      existingUnitCost: ingState.unit_cost,
      incomingQty: qty,
      incomingUnitCost: effectiveIncomingCost,
    });

    const lineSubtotal = Math.max(0, Number(item.subtotal ?? 0));
    const ratio =
      totalSubtotal > 0
        ? lineSubtotal / totalSubtotal
        : items.length > 0
          ? 1 / items.length
          : 0;
    const itemPurchasePrice = Math.max(
      0,
      roundRupiah(Number(item.unit_cost ?? 0))
    );
    const unitDiscount =
      qty > 0
        ? Math.max(0, roundRupiah((Number(po.discount_amount ?? 0) * ratio) / qty))
        : 0;
    const unitShipping =
      qty > 0
        ? Math.max(0, roundRupiah((Number(po.shipping_cost ?? 0) * ratio) / qty))
        : 0;
    const unitPpn =
      qty > 0
        ? Math.max(0, roundRupiah((Number(po.ppn_amount ?? 0) * ratio) / qty))
        : 0;

    ingState.current_stock = stockAfter;
    ingState.unit_cost = newUnitCost;

    ingUpdatePromises.push(
      (async () => {
        const { error: updateErr } = await admin
          .from("central_ingredients")
          .update({
            current_stock: stockAfter,
            unit_cost: newUnitCost,
            purchase_price: itemPurchasePrice,
            purchase_discount: unitDiscount,
            shipping_cost: unitShipping,
            ppn_amount: unitPpn,
            updated_by: staff.userId,
          })
          .eq("id", item.ingredient_id);
        if (updateErr && isMissingPricingColumnError(updateErr.message)) {
          await admin
            .from("central_ingredients")
            .update({
              current_stock: stockAfter,
              unit_cost: newUnitCost,
              updated_by: staff.userId,
            })
            .eq("id", item.ingredient_id);
        }
      })()
    );

    movementInserts.push({
      central_ingredient_id: item.ingredient_id,
      movement_type: "po_receive",
      qty_delta: qty,
      stock_before: stockBefore,
      stock_after: stockAfter,
      unit_cost: effectiveIncomingCost,
      total_cost: roundRupiah(qty * effectiveIncomingCost),
      reference_type: "central_purchase_order",
      reference_id: poId,
      reference_no: String(po.po_no),
      notes: `Terima PO Supplier ${po.supplier_name_snapshot}`,
      created_by: staff.userId,
      created_by_name: staff.fullName,
    });
  }

  await Promise.all([
    ...ingUpdatePromises,
    movementInserts.length > 0
      ? admin.from("central_stock_movements").insert(movementInserts)
      : Promise.resolve({ error: null }),
  ]);

  if (!immediate && Number(po.total_amount) > 0) {
    const { data: sup } = await admin
      .from("central_suppliers")
      .select("payable_balance")
      .eq("id", po.supplier_id)
      .maybeSingle();
    if (sup) {
      await admin
        .from("central_suppliers")
        .update({
          payable_balance:
            Number(sup.payable_balance ?? 0) + Number(po.total_amount),
        })
        .eq("id", po.supplier_id);
    }
  }

  if (Number(po.total_amount) > 0) {
    await admin.from("accounting_journals").insert({
      outlet_id: null,
      warehouse_scope: "central",
      journal_no: makeCentralDocNo("JV-CTR"),
      entry_date: toWibDateString(),
      description: `Penerimaan PO Gudang Umum ${po.po_no} (${po.supplier_name_snapshot}) - ${po.payment_type}`,
      debit_account: "Persediaan Gudang Umum",
      credit_account: resolvePoReceiveCreditAccount(String(po.payment_type)),
      amount: Number(po.total_amount),
      source_type: "central_po_received",
      reference_id: poId,
      created_by: staff.userId,
      created_by_name: staff.fullName,
    });
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `PO ${po.po_no} diterima. Stok Gudang Umum & Kartu Stok telah diperbarui.`,
  };
}

export async function payCentralPurchaseOrderAction(params: {
  poId: string;
  method: "cash" | "transfer";
}): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(params.poId).success) {
    return { ok: false, message: "ID PO tidak valid." };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_po");
  const admin = createSupabaseAdminClient();

  const { data: po } = await admin
    .from("central_purchase_orders")
    .select("*")
    .eq("id", params.poId)
    .maybeSingle();

  if (!po || po.status !== "diterima") {
    return { ok: false, message: "Hanya PO berstatus Diterima (Tempo) yang dapat dilunasi." };
  }

  const remaining = Math.max(
    0,
    Number(po.total_amount) - Number(po.paid_amount ?? 0)
  );
  const { error } = await admin
    .from("central_purchase_orders")
    .update({
      status: "lunas",
      paid_amount: Number(po.total_amount),
      paid_at: new Date().toISOString(),
    })
    .eq("id", params.poId)
    .eq("status", "diterima");

  if (error) {
    return { ok: false, message: error.message };
  }

  if (remaining > 0) {
    const { data: sup } = await admin
      .from("central_suppliers")
      .select("payable_balance")
      .eq("id", po.supplier_id)
      .maybeSingle();
    if (sup) {
      await admin
        .from("central_suppliers")
        .update({
          payable_balance: Math.max(
            0,
            Number(sup.payable_balance ?? 0) - remaining
          ),
        })
        .eq("id", po.supplier_id);
    }

    await admin.from("accounting_journals").insert({
      outlet_id: null,
      warehouse_scope: "central",
      journal_no: makeCentralDocNo("JV-CTR-PAY"),
      entry_date: toWibDateString(),
      description: `Pelunasan Hutang PO Gudang Umum ${po.po_no} (${po.supplier_name_snapshot})`,
      debit_account: "Hutang Usaha",
      credit_account: resolvePoPayoffCreditAccount(params.method),
      amount: remaining,
      source_type: "central_po_paid",
      reference_id: params.poId,
      created_by: staff.userId,
      created_by_name: staff.fullName,
    });
  }

  revalidateWarehousePaths();
  return { ok: true, message: `PO ${po.po_no} berhasil ditandai Lunas.` };
}

const cancelCentralPoSchema = z.object({
  poId: z.string().uuid("ID PO tidak valid."),
  reason: z.string().trim().min(5, "Alasan pembatalan PO minimal 5 karakter.").max(250),
});

export async function cancelCentralPurchaseOrderAction(
  rawInput: z.infer<typeof cancelCentralPoSchema>
): Promise<ActionResult> {
  const parsed = cancelCentralPoSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data pembatalan PO tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_po");
  const admin = createSupabaseAdminClient();

  const { data: po } = await admin
    .from("central_purchase_orders")
    .select("id, po_no, status, notes")
    .eq("id", parsed.data.poId)
    .maybeSingle();

  if (!po) {
    return { ok: false, message: "PO Gudang Umum tidak ditemukan." };
  }
  if (po.status !== "pending" && po.status !== "dikirim") {
    return {
      ok: false,
      message:
        "Hanya PO berstatus Pending / Dikirim (belum diterima barangnya) yang dapat dibatalkan.",
    };
  }

  const cancelNote = `[Dibatalkan oleh ${staff.fullName}: ${parsed.data.reason}]`;
  const mergedNotes = po.notes ? `${String(po.notes)} • ${cancelNote}` : cancelNote;

  const { error } = await admin
    .from("central_purchase_orders")
    .update({
      status: "cancelled",
      notes: mergedNotes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.poId)
    .in("status", ["pending", "dikirim"]);

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `PO ${po.po_no} berhasil dibatalkan.`,
  };
}

// ============================================================================
// 3. STOCK OPNAME (SO) GUDANG UMUM (BLIND COUNT + APPROVAL)
// ============================================================================

export interface CentralOpnamePageData {
  schemaReady: boolean;
  schemaMessage?: string;
  ingredients: Array<{
    id: string;
    sku: string | null;
    name: string;
    category: string;
    unit: string;
    unit_cost: number;
  }>;
  opnames: CentralStockOpnameRow[];
}

export async function getCentralOpnamesData(): Promise<CentralOpnamePageData> {
  await requireStaffRole(["owner", "warehouse"], "gudang_opname");
  const admin = createSupabaseAdminClient();

  const [ingRes, opRes] = await Promise.all([
    admin
      .from("central_ingredients")
      .select("id, sku, name, category, unit, unit_cost")
      .is("deleted_at", null)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    admin
      .from("central_stock_opnames")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const errMsg = ingRes.error?.message || opRes.error?.message;
  if (errMsg && isMissingCentralSchemaError(errMsg)) {
    return {
      schemaReady: false,
      schemaMessage: formatCentralSchemaHint(errMsg),
      ingredients: [],
      opnames: [],
    };
  }

  return {
    schemaReady: true,
    ingredients: (ingRes.data ?? []) as CentralOpnamePageData["ingredients"],
    opnames: (opRes.data ?? []) as CentralStockOpnameRow[],
  };
}

const submitCentralOpnameSchema = z.object({
  opnameDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300).optional(),
  counts: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        physicalQty: z.number().min(0),
      })
    )
    .min(1, "Minimal 1 barang dihitung pada Stock Opname."),
});

export async function submitCentralOpnameAction(
  rawInput: z.infer<typeof submitCentralOpnameSchema>
): Promise<ActionResult> {
  const parsed = submitCentralOpnameSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data SO tidak valid.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_opname");
  const admin = createSupabaseAdminClient();
  const data = parsed.data;

  const { data: dbIngs } = await admin
    .from("central_ingredients")
    .select("id, name, unit, current_stock, unit_cost")
    .in(
      "id",
      data.counts.map((c) => c.ingredientId)
    )
    .is("deleted_at", null);

  const ingMap = new Map((dbIngs ?? []).map((i) => [String(i.id), i]));
  const itemsJson: StockOpnameItemJson[] = [];
  let totalVarianceAmount = 0;

  for (const row of data.counts) {
    const dbIng = ingMap.get(row.ingredientId);
    if (!dbIng) continue;
    const sysQty = roundStockQty(Number(dbIng.current_stock ?? 0));
    const physQty = roundStockQty(row.physicalQty);
    const varianceQty = roundStockQty(physQty - sysQty);
    const unitCost = Number(dbIng.unit_cost ?? 0);
    const varianceAmount = roundRupiah(varianceQty * unitCost);
    totalVarianceAmount += varianceAmount;

    itemsJson.push({
      ingredient_id: String(dbIng.id),
      ingredient_name: String(dbIng.name),
      unit: String(dbIng.unit),
      system_qty: sysQty,
      physical_qty: physQty,
      variance_qty: varianceQty,
      unit_cost: unitCost,
      variance_amount: varianceAmount,
    });
  }

  if (itemsJson.length === 0) {
    return { ok: false, message: "Tidak ada item valid untuk disubmit." };
  }

  const opnameNo = makeCentralDocNo("SO-CTR", data.opnameDate);
  const { error } = await admin.from("central_stock_opnames").insert({
    opname_no: opnameNo,
    opname_date: data.opnameDate,
    status: "waiting_approval",
    items_json: itemsJson,
    total_variance_amount: totalVarianceAmount,
    notes: data.notes || null,
    submitted_by_name: staff.fullName,
    created_by: staff.userId,
  });

  if (error) {
    return { ok: false, message: formatCentralSchemaHint(error.message) };
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message: `Stock Opname Gudang Umum ${opnameNo} dikirim & menunggu approval.`,
  };
}

export async function approveOrRejectCentralOpnameAction(params: {
  opnameId: string;
  decision: "approved" | "rejected";
  notes?: string;
}): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(params.opnameId).success) {
    return { ok: false, message: "ID Stock Opname tidak valid." };
  }

  const staff = await requireStaffRole(["owner"], "gudang_umum");
  const admin = createSupabaseAdminClient();

  const { data: op } = await admin
    .from("central_stock_opnames")
    .select("*")
    .eq("id", params.opnameId)
    .maybeSingle();

  if (!op || op.status !== "waiting_approval") {
    return { ok: false, message: "SO tidak ditemukan atau sudah diproses." };
  }

  const nowIso = new Date().toISOString();
  const { data: locked, error: updErr } = await admin
    .from("central_stock_opnames")
    .update({
      status: params.decision,
      approved_by: staff.userId,
      approved_by_name: staff.fullName,
      approved_at: nowIso,
      notes: params.notes ? `${op.notes ? `${op.notes} | ` : ""}${params.notes}` : op.notes,
    })
    .eq("id", params.opnameId)
    .eq("status", "waiting_approval")
    .select("id")
    .maybeSingle();

  if (updErr || !locked) {
    return {
      ok: false,
      message: updErr?.message ?? "SO sudah diproses di perangkat lain.",
    };
  }

  if (params.decision === "approved") {
    const items = (op.items_json ?? []) as StockOpnameItemJson[];
    const itemIds = Array.from(new Set(items.map((i) => i.ingredient_id)));
    const { data: dbIngs } =
      itemIds.length > 0
        ? await admin
            .from("central_ingredients")
            .select("id, current_stock, unit_cost")
            .in("id", itemIds)
        : { data: [] };

    const ingMap = new Map(
      (dbIngs ?? []).map((ing) => [
        String(ing.id),
        {
          current_stock: Number(ing.current_stock ?? 0),
          unit_cost: Number(ing.unit_cost ?? 0),
        },
      ])
    );

    const updatePromises: Array<PromiseLike<unknown>> = [];
    const movementRows: Array<Record<string, unknown>> = [];

    for (const item of items) {
      const ing = ingMap.get(item.ingredient_id);
      if (!ing) continue;

      const stockBefore = ing.current_stock;
      const stockAfter = roundStockQty(item.physical_qty);
      const delta = roundStockQty(stockAfter - stockBefore);

      updatePromises.push(
        admin
          .from("central_ingredients")
          .update({
            current_stock: stockAfter,
            updated_by: staff.userId,
          })
          .eq("id", item.ingredient_id)
      );

      if (delta !== 0) {
        const effUnitCost = Number(ing.unit_cost ?? item.unit_cost ?? 0);
        movementRows.push({
          central_ingredient_id: item.ingredient_id,
          movement_type: "opname_adjustment",
          qty_delta: delta,
          stock_before: stockBefore,
          stock_after: stockAfter,
          unit_cost: effUnitCost,
          total_cost: roundRupiah(Math.abs(delta) * effUnitCost),
          reference_type: "central_stock_opname",
          reference_id: params.opnameId,
          reference_no: String(op.opname_no),
          notes: `Approval SO Gudang Umum oleh ${staff.fullName}`,
          created_by: staff.userId,
          created_by_name: staff.fullName,
        });
      }
    }

    await Promise.all([
      ...updatePromises,
      movementRows.length > 0
        ? admin.from("central_stock_movements").insert(movementRows)
        : Promise.resolve({ error: null }),
    ]);

    const totalVar = Number(op.total_variance_amount ?? 0);
    if (totalVar !== 0) {
      await admin.from("accounting_journals").insert({
        outlet_id: null,
        warehouse_scope: "central",
        journal_no: makeCentralDocNo("JV-SO-CTR"),
        entry_date: toWibDateString(),
        description: `Penyesuaian Stock Opname Gudang Umum ${op.opname_no}`,
        debit_account:
          totalVar > 0 ? "Persediaan Gudang Umum" : "Beban Selisih Stok",
        credit_account:
          totalVar > 0 ? "Pendapatan Selisih Stok" : "Persediaan Gudang Umum",
        amount: Math.abs(totalVar),
        source_type: "central_opname",
        reference_id: params.opnameId,
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    }
  }

  revalidateWarehousePaths();
  return {
    ok: true,
    message:
      params.decision === "approved"
        ? `SO ${op.opname_no} disetujui & stok Gudang Umum diperbarui.`
        : `SO ${op.opname_no} ditolak.`,
  };
}

// ============================================================================
// 4. KARTU STOK GUDANG UMUM & KARTU STOK OUTLET (DENGAN USER + DATETIME WIB)
// ============================================================================

export interface CentralStockCardRowView extends CentralStockMovementRow {
  ingredient_name: string;
  sku: string | null;
  unit: string;
  category: string;
}

export interface CentralStockCardData {
  schemaReady: boolean;
  schemaMessage?: string;
  ingredients: Array<{ id: string; name: string; unit: string; current_stock: number }>;
  movements: CentralStockCardRowView[];
  filterLabel: string;
  activeStartDate: string;
  activeEndDate: string;
}

export async function getCentralStockCardData(params?: {
  ingredientId?: string;
  startDate?: string;
  endDate?: string;
  movementType?: string;
  showAllDates?: boolean;
}): Promise<CentralStockCardData> {
  await requireStaffRole(["owner", "warehouse"], "gudang_kartu_stok");
  const admin = createSupabaseAdminClient();

  const todayWib = toWibDateString();
  const useAllDates = params?.showAllDates === true;
  const resolvedStart = useAllDates ? "" : params?.startDate || todayWib;
  const resolvedEnd = useAllDates ? "" : params?.endDate || resolvedStart;

  const [ingRes, movRes] = await Promise.all([
    admin
      .from("central_ingredients")
      .select("id, sku, name, unit, category, current_stock")
      .is("deleted_at", null)
      .order("name", { ascending: true }),
    (() => {
      let q = admin
        .from("central_stock_movements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (params?.ingredientId && params.ingredientId !== "all") {
        q = q.eq("central_ingredient_id", params.ingredientId);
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

  const errMsg = ingRes.error?.message || movRes.error?.message;
  if (errMsg && isMissingCentralSchemaError(errMsg)) {
    return {
      schemaReady: false,
      schemaMessage: formatCentralSchemaHint(errMsg),
      ingredients: [],
      movements: [],
      filterLabel: "Semua Periode",
      activeStartDate: resolvedStart,
      activeEndDate: resolvedEnd,
    };
  }

  const ingLookup = new Map(
    (ingRes.data ?? []).map((i) => [
      String(i.id),
      {
        name: String(i.name),
        sku: (i.sku as string | null) ?? null,
        unit: String(i.unit),
        category: String(i.category ?? "Bahan Umum"),
        current_stock: Number(i.current_stock ?? 0),
      },
    ])
  );

  const movements: CentralStockCardRowView[] = (
    (movRes.data ?? []) as CentralStockMovementRow[]
  ).map((m) => {
    const meta = ingLookup.get(m.central_ingredient_id);
    return {
      ...m,
      qty_delta: Number(m.qty_delta ?? 0),
      stock_before: Number(m.stock_before ?? 0),
      stock_after: Number(m.stock_after ?? 0),
      ingredient_name: meta?.name ?? "Barang Dihapus",
      sku: meta?.sku ?? null,
      unit: meta?.unit ?? "pcs",
      category: meta?.category ?? "Bahan Umum",
    };
  });

  const range = useAllDates
    ? null
    : parseWibDateRange(resolvedStart, resolvedEnd);
  return {
    schemaReady: true,
    ingredients: (ingRes.data ?? []).map((i) => ({
      id: String(i.id),
      name: String(i.name),
      unit: String(i.unit),
      current_stock: Number(i.current_stock ?? 0),
    })),
    movements,
    filterLabel: useAllDates
      ? "Semua Tanggal (Maks. 500 Transaksi)"
      : range?.label ?? `Hari Ini (${resolvedStart})`,
    activeStartDate: resolvedStart,
    activeEndDate: resolvedEnd,
  };
}
