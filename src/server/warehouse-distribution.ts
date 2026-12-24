"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import {
  calculateWeightedAverageUnitCost,
  computeStockAfterDelta,
  roundStockQty,
  validateTransferEndpoints,
} from "@/lib/central-warehouse";
import { toWibDateString } from "@/lib/datetime";
import {
  applyLocationStockDelta,
  reconcileStorageStockWithPhysicalTotal,
} from "@/lib/inventory-sync";
import { roundRupiah } from "@/lib/money";
import { resolveWritableOutletId } from "@/lib/outlets";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hasUserPermission } from "@/lib/auth";
import type {
  CentralIngredientRow,
  IngredientRow,
  IngredientStorageStock,
  OutletStockRequestItemRow,
  OutletStockRequestRow,
  WarehouseEndpointType,
  WarehouseTransferItemRow,
  WarehouseTransferRow,
} from "@/lib/types/database";
import { requireStaffRole, type ActionResult } from "./auth";
import { ensureOutletIngredientMappedForCentral } from "./central-warehouse";

function makeDistDocNo(prefix: string, dateYmd?: string): string {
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
    return "Tabel Distribusi & Mutasi Gudang Umum belum dimigrasi di Supabase. Jalankan file migrasi 20261218000026_central_warehouse_and_distribution.sql terlebih dahulu.";
  }
  return message;
}

function revalidateDistributionPaths(): void {
  revalidateTag("sidebar_badges");
  revalidatePath("/dashboard/gudang-umum");
  revalidatePath("/dashboard/gudang-umum/distribusi");
  revalidatePath("/dashboard/gudang-umum/kartu-stok");
  revalidatePath("/dashboard/transfer-stok");
  revalidatePath("/dashboard/request-barang");
  revalidatePath("/dashboard/inventory/min-stok");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/keuangan");
}

export interface WarehouseTransferWithItems extends WarehouseTransferRow {
  items: WarehouseTransferItemRow[];
}

export interface OutletStockRequestWithItems extends OutletStockRequestRow {
  items: OutletStockRequestItemRow[];
}

export interface WarehouseDistributionPageData {
  schemaReady: boolean;
  schemaMessage?: string;
  activeScope: "central" | "outlet";
  activeOutletId: string | null;
  activeOutletName: string;
  canManageCentral: boolean;
  outlets: Array<{ id: string; name: string }>;
  centralCategories: Array<{ id: string; name: string }>;
  outletCategories: Array<{ outletId: string; name: string }>;
  centralIngredients: CentralIngredientRow[];
  outletIngredients: IngredientRow[];
  outletMappings: Array<{
    central_ingredient_id: string;
    outlet_id: string;
    outlet_ingredient_id: string;
  }>;
  incomingPendingTransfers: WarehouseTransferWithItems[];
  transfers: WarehouseTransferWithItems[];
  requests: OutletStockRequestWithItems[];
}

export async function getWarehouseDistributionData(params?: {
  scope?: "central" | "outlet";
  mode?: "transfer" | "request";
}): Promise<WarehouseDistributionPageData> {
  const requestedScope = params?.scope ?? "outlet";
  const requiredPerm =
    requestedScope === "central"
      ? "gudang_distribusi"
      : params?.mode === "request"
        ? "inventory_request"
        : "inventory_transfer";
  const staff =
    requestedScope === "central"
      ? await requireStaffRole(["owner", "warehouse"], requiredPerm)
      : await requireStaffRole(["owner", "warehouse", "cashier"], requiredPerm);

  const admin = createSupabaseAdminClient();
  const activeOutletId =
    requestedScope === "central"
      ? null
      : resolveWritableOutletId({
          role: staff.role,
          assignedOutletId: staff.outletId,
          selectedOutletId: staff.selectedOutletId,
        });

  const canManageCentral =
    staff.role === "owner" ||
    Boolean(staff.customPermissions?.gudang_umum ?? staff.role === "warehouse");

  const isOutletTransferOnly =
    requestedScope === "outlet" && params?.mode === "transfer";
  const isOutletRequestOnly =
    requestedScope === "outlet" && params?.mode === "request";
  const needsTransfers = !isOutletRequestOnly;
  const needsRequests = !isOutletTransferOnly;
  const needsCentralCatalog = !isOutletTransferOnly;
  const needsOutletIngredients = !isOutletTransferOnly;
  const needsCategories = requestedScope === "central";

  const emptyListRes = Promise.resolve({ data: [], error: null });

  const [
    outletsRes,
    centralCatRes,
    centralIngRes,
    mappingRes,
    outletCatRes,
    outletIngRes,
    transfersRes,
    requestsRes,
  ] = await Promise.all([
    admin
      .from("outlets")
      .select("id, name")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    needsCategories
      ? admin
          .from("central_inventory_categories")
          .select("id, name")
          .is("deleted_at", null)
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
      : emptyListRes,
    needsCentralCatalog
      ? admin
          .from("central_ingredients")
          .select("*")
          .is("deleted_at", null)
          .eq("is_active", true)
          .order("name", { ascending: true })
      : emptyListRes,
    needsCentralCatalog
      ? (() => {
          let mq = admin
            .from("central_outlet_item_mappings")
            .select("central_ingredient_id, outlet_id, outlet_ingredient_id")
            .is("deleted_at", null)
            .eq("is_active", true);
          if (requestedScope === "outlet" && activeOutletId) {
            mq = mq.eq("outlet_id", activeOutletId);
          }
          return mq;
        })()
      : emptyListRes,
    needsCategories
      ? admin
          .from("inventory_categories")
          .select("outlet_id, name")
          .eq("scope", "ingredient")
          .is("deleted_at", null)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
      : emptyListRes,
    needsOutletIngredients
      ? requestedScope === "outlet" && activeOutletId
        ? admin
            .from("ingredients")
            .select("*")
            .eq("outlet_id", activeOutletId)
            .is("deleted_at", null)
            .eq("is_active", true)
            .order("name", { ascending: true })
        : canManageCentral
          ? admin
              .from("ingredients")
              .select("*")
              .is("deleted_at", null)
              .eq("is_active", true)
              .order("name", { ascending: true })
          : emptyListRes
      : emptyListRes,
    needsTransfers
      ? (() => {
          let tq = admin
            .from("warehouse_transfers")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(120);
          if (requestedScope === "outlet" && activeOutletId) {
            tq = tq.or(
              `source_outlet_id.eq.${activeOutletId},target_outlet_id.eq.${activeOutletId}`
            );
          }
          return tq;
        })()
      : emptyListRes,
    needsRequests
      ? (() => {
          let rq = admin
            .from("outlet_stock_requests")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(120);
          if (requestedScope === "outlet" && activeOutletId) {
            rq = rq.eq("outlet_id", activeOutletId);
          }
          return rq;
        })()
      : emptyListRes,
  ]);

  const errMsg =
    centralCatRes.error?.message ||
    centralIngRes.error?.message ||
    mappingRes.error?.message ||
    transfersRes.error?.message ||
    requestsRes.error?.message;

  const outlets = (outletsRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const activeOutletName =
    activeOutletId
      ? outlets.find((o) => o.id === activeOutletId)?.name ?? "Outlet Aktif"
      : "Gudang Umum (Pusat)";

  if (errMsg && isMissingCentralSchemaError(errMsg)) {
    return {
      schemaReady: false,
      schemaMessage: formatCentralSchemaHint(errMsg),
      activeScope: requestedScope,
      activeOutletId,
      activeOutletName,
      canManageCentral,
      outlets,
      centralCategories: [],
      outletCategories: [],
      centralIngredients: [],
      outletIngredients: [],
      outletMappings: [],
      incomingPendingTransfers: [],
      transfers: [],
      requests: [],
    };
  }

  const rawTransfers = (transfersRes.data ?? []) as WarehouseTransferRow[];
  const rawRequests = (requestsRes.data ?? []) as OutletStockRequestRow[];

  const scopedTransfers =
    requestedScope === "central"
      ? rawTransfers
      : rawTransfers.filter(
          (t) =>
            t.source_outlet_id === activeOutletId ||
            t.target_outlet_id === activeOutletId
        );

  const scopedRequests =
    requestedScope === "central"
      ? rawRequests
      : rawRequests.filter((r) => r.outlet_id === activeOutletId);

  const transferIds = scopedTransfers.map((t) => t.id);
  const requestIds = scopedRequests.map((r) => r.id);

  const [trfItemsRes, reqItemsRes] = await Promise.all([
    transferIds.length > 0
      ? admin
          .from("warehouse_transfer_items")
          .select("*")
          .in("transfer_id", transferIds)
      : Promise.resolve({ data: [], error: null }),
    requestIds.length > 0
      ? admin
          .from("outlet_stock_request_items")
          .select("*")
          .in("request_id", requestIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const trfItemMap = new Map<string, WarehouseTransferItemRow[]>();
  for (const row of (trfItemsRes.data ?? []) as WarehouseTransferItemRow[]) {
    const list = trfItemMap.get(row.transfer_id) ?? [];
    list.push({
      ...row,
      qty: Number(row.qty ?? 0),
      unit_cost: Number(row.unit_cost ?? 0),
      subtotal: Number(row.subtotal ?? 0),
    });
    trfItemMap.set(row.transfer_id, list);
  }

  const reqItemMap = new Map<string, OutletStockRequestItemRow[]>();
  for (const row of (reqItemsRes.data ?? []) as OutletStockRequestItemRow[]) {
    const list = reqItemMap.get(row.request_id) ?? [];
    list.push({
      ...row,
      qty_requested: Number(row.qty_requested ?? 0),
      qty_approved:
        row.qty_approved !== null && row.qty_approved !== undefined
          ? Number(row.qty_approved)
          : null,
    });
    reqItemMap.set(row.request_id, list);
  }

  const transfers: WarehouseTransferWithItems[] = scopedTransfers.map((t) => ({
    ...t,
    total_qty: Number(t.total_qty ?? 0),
    total_value: Number(t.total_value ?? 0),
    items: trfItemMap.get(t.id) ?? [],
  }));

  const incomingPendingTransfers = transfers.filter((t) => {
    if (t.status !== "pending_receipt") return false;
    if (requestedScope === "central") {
      return t.target_type === "central";
    }
    return t.target_type === "outlet" && t.target_outlet_id === activeOutletId;
  });

  const requests: OutletStockRequestWithItems[] = scopedRequests.map((r) => ({
    ...r,
    items: reqItemMap.get(r.id) ?? [],
  }));

  const normalizedOutletIngredients = (
    (outletIngRes.data ?? []) as IngredientRow[]
  ).map((i) => ({
    ...i,
    current_stock: Number(i.current_stock ?? 0),
    min_stock: Number(i.min_stock ?? 0),
    unit_cost: Number(i.unit_cost ?? 0),
  }));

  const centralCategories = (centralCatRes.data ?? []).map((c) => ({
    id: String(c.id),
    name: String(c.name),
  }));

  const outletCatSeen = new Set<string>();
  const outletCategories: Array<{ outletId: string; name: string }> = [];
  for (const row of outletCatRes.error ? [] : (outletCatRes.data ?? [])) {
    const oid = String(row.outlet_id ?? "");
    const cname = String(row.name ?? "").trim();
    if (!oid || !cname) continue;
    const key = `${oid}::${cname.toLowerCase()}`;
    if (!outletCatSeen.has(key)) {
      outletCatSeen.add(key);
      outletCategories.push({ outletId: oid, name: cname });
    }
  }
  for (const ing of normalizedOutletIngredients) {
    const oid = String(ing.outlet_id ?? "");
    const cname = String(ing.category ?? "").trim();
    if (!oid || !cname) continue;
    const key = `${oid}::${cname.toLowerCase()}`;
    if (!outletCatSeen.has(key)) {
      outletCatSeen.add(key);
      outletCategories.push({ outletId: oid, name: cname });
    }
  }

  return {
    schemaReady: true,
    activeScope: requestedScope,
    activeOutletId,
    activeOutletName,
    canManageCentral,
    outlets,
    centralCategories,
    outletCategories,
    centralIngredients: (
      (centralIngRes.data ?? []) as CentralIngredientRow[]
    ).map((i) => ({
      ...i,
      current_stock: Number(i.current_stock ?? 0),
      min_stock: Number(i.min_stock ?? 0),
      unit_cost: Number(i.unit_cost ?? 0),
    })),
    outletIngredients: normalizedOutletIngredients,
    outletMappings: (mappingRes.data ?? []) as Array<{
      central_ingredient_id: string;
      outlet_id: string;
      outlet_ingredient_id: string;
    }>,
    incomingPendingTransfers,
    transfers,
    requests,
  };
}

// ============================================================================
// 1. BUAT MUTASI / TRANSFER ANTAR GUDANG UMUM <-> OUTLET A <-> OUTLET B
// ============================================================================

const createTransferSchema = z.object({
  sourceType: z.enum(["central", "outlet"]),
  sourceOutletId: z.string().uuid().optional().nullable(),
  targetType: z.enum(["central", "outlet"]),
  targetOutletId: z.string().uuid().optional().nullable(),
  transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  requestId: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        centralIngredientId: z.string().uuid().optional().nullable(),
        sourceOutletIngredientId: z.string().uuid().optional().nullable(),
        qty: z.number().positive("Jumlah transfer harus > 0."),
      })
    )
    .min(1, "Pilih minimal 1 barang untuk ditransfer."),
});

export async function createWarehouseTransferAction(
  rawInput: z.infer<typeof createTransferSchema>
): Promise<ActionResult> {
  const parsed = createTransferSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data mutasi tidak valid.",
    };
  }

  const data = parsed.data;
  const staff =
    data.sourceType === "central"
      ? await requireStaffRole(["owner", "warehouse"], "gudang_distribusi")
      : await requireStaffRole(
          ["owner", "warehouse", "cashier"],
          "inventory_transfer"
        );

  const resolvedSourceOutletId =
    data.sourceType === "outlet"
      ? data.sourceOutletId ??
        resolveWritableOutletId({
          role: staff.role,
          assignedOutletId: staff.outletId,
          selectedOutletId: staff.selectedOutletId,
        })
      : null;

  const endpointCheck = validateTransferEndpoints({
    sourceType: data.sourceType,
    sourceOutletId: resolvedSourceOutletId,
    targetType: data.targetType,
    targetOutletId: data.targetOutletId ?? null,
  });
  if (!endpointCheck.ok) {
    return endpointCheck;
  }

  const canManageCentral =
    staff.role === "owner" ||
    Boolean(staff.customPermissions?.gudang_umum ?? staff.role === "warehouse");

  if (
    data.sourceType === "outlet" &&
    !canManageCentral &&
    resolvedSourceOutletId !== staff.outletId
  ) {
    return {
      ok: false,
      message: "Anda hanya dapat mengirim mutasi dari outlet tempat Anda bertugas.",
    };
  }

  const admin = createSupabaseAdminClient();
  const transferDate = data.transferDate ?? toWibDateString();
  const transferNo = makeDistDocNo("TRF", transferDate);

  const { data: outletsData } = await admin
    .from("outlets")
    .select("id, name")
    .is("deleted_at", null);
  const outletMap = new Map(
    (outletsData ?? []).map((o) => [String(o.id), String(o.name)])
  );

  const sourceLabel =
    data.sourceType === "central"
      ? "Gudang Umum (Pusat)"
      : outletMap.get(resolvedSourceOutletId!) ?? "Outlet Asal";
  const targetLabel =
    data.targetType === "central"
      ? "Gudang Umum (Pusat)"
      : outletMap.get(data.targetOutletId!) ?? "Outlet Tujuan";

  // Siapkan item & validasi kecukupan stok sumber
  const preparedItems: Array<{
    centralIngredientId: string | null;
    sourceOutletIngredientId: string | null;
    targetOutletIngredientId: string | null;
    itemName: string;
    unit: string;
    qty: number;
    unitCost: number;
    subtotal: number;
    sourceBefore: number;
    sourceAfter: number;
    sourceStorageAfter?: IngredientStorageStock;
  }> = [];

  try {
    if (data.sourceType === "central") {
      const centralIds = data.items
        .map((i) => i.centralIngredientId)
        .filter((v): v is string => Boolean(v));
      const { data: centralIngs } = await admin
        .from("central_ingredients")
        .select("*")
        .in("id", centralIds)
        .is("deleted_at", null);

      const centralMap = new Map(
        (centralIngs ?? []).map((c) => [String(c.id), c])
      );

      for (const reqItem of data.items) {
        if (!reqItem.centralIngredientId) {
          return { ok: false, message: "Item Gudang Umum tidak valid." };
        }
        const cIng = centralMap.get(reqItem.centralIngredientId);
        if (!cIng) {
          return {
            ok: false,
            message: "Salah satu barang Gudang Umum tidak ditemukan.",
          };
        }
        const qty = roundStockQty(reqItem.qty);
        const before = Number(cIng.current_stock ?? 0);
        const after = computeStockAfterDelta(before, -qty);
        if (after < 0) {
          return {
            ok: false,
            message: `Stok "${cIng.name}" di Gudang Umum tidak mencukupi (tersedia ${before} ${cIng.unit}, diminta ${qty}).`,
          };
        }

        const mapped = await ensureOutletIngredientMappedForCentral({
          admin,
          centralIngredient: {
            id: String(cIng.id),
            name: String(cIng.name),
            category: String(cIng.category),
            unit: String(cIng.unit),
            min_stock: Number(cIng.min_stock ?? 0),
            unit_cost: Number(cIng.unit_cost ?? 0),
          },
          outletId: data.targetOutletId!,
          actorId: staff.userId,
          actorName: staff.fullName,
        });

        const unitCost = Number(cIng.unit_cost ?? 0);
        preparedItems.push({
          centralIngredientId: String(cIng.id),
          sourceOutletIngredientId: null,
          targetOutletIngredientId: mapped.outletIngredientId,
          itemName: String(cIng.name),
          unit: String(cIng.unit),
          qty,
          unitCost,
          subtotal: roundRupiah(qty * unitCost),
          sourceBefore: before,
          sourceAfter: after,
        });
      }
    } else {
      // Source adalah Outlet
      const outletIngIds = data.items
        .map((i) => i.sourceOutletIngredientId)
        .filter((v): v is string => Boolean(v));
      const { data: srcIngs } = await admin
        .from("ingredients")
        .select("*")
        .eq("outlet_id", resolvedSourceOutletId!)
        .in("id", outletIngIds)
        .is("deleted_at", null);

      const srcMap = new Map((srcIngs ?? []).map((i) => [String(i.id), i]));

      // Lookup mapping central_ingredient jika ada
      const { data: srcMappings } = await admin
        .from("central_outlet_item_mappings")
        .select("central_ingredient_id, outlet_ingredient_id")
        .eq("outlet_id", resolvedSourceOutletId!)
        .in("outlet_ingredient_id", outletIngIds)
        .is("deleted_at", null);

      const centralBySrcOutletIng = new Map(
        (srcMappings ?? []).map((m) => [
          String(m.outlet_ingredient_id),
          String(m.central_ingredient_id),
        ])
      );

      for (const reqItem of data.items) {
        if (!reqItem.sourceOutletIngredientId) {
          return { ok: false, message: "Item outlet asal tidak valid." };
        }
        const sIng = srcMap.get(reqItem.sourceOutletIngredientId);
        if (!sIng) {
          return {
            ok: false,
            message: "Salah satu bahan baku outlet asal tidak ditemukan.",
          };
        }
        const qty = roundStockQty(reqItem.qty);
        const before = Number(sIng.current_stock ?? 0);
        const after = computeStockAfterDelta(before, -qty);
        if (after < 0) {
          return {
            ok: false,
            message: `Stok "${sIng.name}" di ${sourceLabel} tidak mencukupi (tersedia ${before} ${sIng.unit}, diminta ${qty}).`,
          };
        }

        const storageAfter = reconcileStorageStockWithPhysicalTotal({
          currentStorage: sIng.storage_stock as IngredientStorageStock | null,
          physicalTotal: after,
        });

        let centralId = centralBySrcOutletIng.get(String(sIng.id)) ?? null;
        let targetOutletIngId: string | null = null;

        if (data.targetType === "central") {
          if (!centralId) {
            // Cocokkan atau buat item di Gudang Umum untuk retur
            const { data: existingCentral } = await admin
              .from("central_ingredients")
              .select("id, name, unit")
              .is("deleted_at", null);
            const matchedCentral = (existingCentral ?? []).find(
              (c) =>
                String(c.name).trim().toLowerCase() ===
                  String(sIng.name).trim().toLowerCase() &&
                String(c.unit).trim().toLowerCase() ===
                  String(sIng.unit).trim().toLowerCase()
            );
            centralId = matchedCentral ? String(matchedCentral.id) : null;
          }
          if (!centralId) {
            return {
              ok: false,
              message: `Barang "${sIng.name}" belum terdaftar/dipetakan di Gudang Umum.`,
            };
          }
        } else {
          // Outlet A -> Outlet B: pastikan bahan ada di Outlet B
          if (centralId) {
            const { data: cRow } = await admin
              .from("central_ingredients")
              .select("id, name, category, unit, min_stock, unit_cost")
              .eq("id", centralId)
              .maybeSingle();
            if (cRow) {
              const mapped = await ensureOutletIngredientMappedForCentral({
                admin,
                centralIngredient: {
                  id: String(cRow.id),
                  name: String(cRow.name),
                  category: String(cRow.category),
                  unit: String(cRow.unit),
                  min_stock: Number(cRow.min_stock ?? 0),
                  unit_cost: Number(cRow.unit_cost ?? 0),
                },
                outletId: data.targetOutletId!,
                actorId: staff.userId,
                actorName: staff.fullName,
              });
              targetOutletIngId = mapped.outletIngredientId;
            }
          }

          if (!targetOutletIngId) {
            // Cocokkan nama & unit langsung di outlet tujuan, atau buat baru
            const { data: tgtIngs } = await admin
              .from("ingredients")
              .select("id, name, unit")
              .eq("outlet_id", data.targetOutletId!)
              .is("deleted_at", null);
            const matchedTgt = (tgtIngs ?? []).find(
              (t) =>
                String(t.name).trim().toLowerCase() ===
                  String(sIng.name).trim().toLowerCase() &&
                String(t.unit).trim().toLowerCase() ===
                  String(sIng.unit).trim().toLowerCase()
            );
            if (matchedTgt) {
              targetOutletIngId = String(matchedTgt.id);
            } else {
              const { data: createdTgt } = await admin
                .from("ingredients")
                .insert({
                  outlet_id: data.targetOutletId!,
                  name: sIng.name,
                  category: sIng.category || "Bahan Umum",
                  unit: sIng.unit,
                  current_stock: 0,
                  min_stock: Number(sIng.min_stock ?? 0),
                  unit_cost: Number(sIng.unit_cost ?? 0),
                  storage_stock: { gudang: 0, dapur: 0, bar: 0 },
                  is_active: true,
                })
                .select("id")
                .single();
              targetOutletIngId = createdTgt ? String(createdTgt.id) : null;
            }
          }
        }

        const unitCost = Number(sIng.unit_cost ?? 0);
        preparedItems.push({
          centralIngredientId: centralId,
          sourceOutletIngredientId: String(sIng.id),
          targetOutletIngredientId: targetOutletIngId,
          itemName: String(sIng.name),
          unit: String(sIng.unit),
          qty,
          unitCost,
          subtotal: roundRupiah(qty * unitCost),
          sourceBefore: before,
          sourceAfter: after,
          sourceStorageAfter: storageAfter,
        });
      }
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Gagal memvalidasi item mutasi stok.",
    };
  }

  const totalQty = roundStockQty(
    preparedItems.reduce((sum, i) => sum + i.qty, 0)
  );
  const totalValue = preparedItems.reduce((sum, i) => sum + i.subtotal, 0);

  const { data: transferDoc, error: trfErr } = await admin
    .from("warehouse_transfers")
    .insert({
      transfer_no: transferNo,
      transfer_date: transferDate,
      source_type: data.sourceType as WarehouseEndpointType,
      source_outlet_id: resolvedSourceOutletId,
      source_label: sourceLabel,
      target_type: data.targetType as WarehouseEndpointType,
      target_outlet_id:
        data.targetType === "outlet" ? data.targetOutletId : null,
      target_label: targetLabel,
      status: "pending_receipt",
      total_items: preparedItems.length,
      total_qty: totalQty,
      total_value: totalValue,
      request_id: data.requestId || null,
      notes: data.notes || null,
      created_by: staff.userId,
      created_by_name: staff.fullName,
    })
    .select("id")
    .single();

  if (trfErr || !transferDoc) {
    return {
      ok: false,
      message: formatCentralSchemaHint(
        trfErr?.message ?? "Gagal membuat dokumen mutasi stok."
      ),
    };
  }

  const transferId = String(transferDoc.id);

  await admin.from("warehouse_transfer_items").insert(
    preparedItems.map((item) => ({
      transfer_id: transferId,
      central_ingredient_id: item.centralIngredientId,
      source_outlet_ingredient_id: item.sourceOutletIngredientId,
      target_outlet_ingredient_id: item.targetOutletIngredientId,
      item_name_snapshot: item.itemName,
      unit: item.unit,
      qty: item.qty,
      unit_cost: item.unitCost,
      subtotal: item.subtotal,
    }))
  );

  // Potong stok pengirim & catat di Kartu Stok pengirim secara paralel (batch)
  const updateTasks: Array<PromiseLike<unknown>> = [];
  const centralMovements: Array<Record<string, unknown>> = [];
  const outletMovements: Array<Record<string, unknown>> = [];

  for (const item of preparedItems) {
    if (data.sourceType === "central" && item.centralIngredientId) {
      updateTasks.push(
        admin
          .from("central_ingredients")
          .update({
            current_stock: item.sourceAfter,
            updated_by: staff.userId,
          })
          .eq("id", item.centralIngredientId)
      );
      centralMovements.push({
        central_ingredient_id: item.centralIngredientId,
        movement_type: "transfer_out",
        qty_delta: -item.qty,
        stock_before: item.sourceBefore,
        stock_after: item.sourceAfter,
        unit_cost: item.unitCost,
        total_cost: item.subtotal,
        reference_type: "warehouse_transfer",
        reference_id: transferId,
        reference_no: transferNo,
        notes: `Kirim mutasi ke ${targetLabel} (menunggu konfirmasi)`,
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    } else if (
      data.sourceType === "outlet" &&
      item.sourceOutletIngredientId &&
      resolvedSourceOutletId
    ) {
      updateTasks.push(
        admin
          .from("ingredients")
          .update({
            current_stock: item.sourceAfter,
            storage_stock: item.sourceStorageAfter,
          })
          .eq("id", item.sourceOutletIngredientId)
      );
      outletMovements.push({
        outlet_id: resolvedSourceOutletId,
        ingredient_id: item.sourceOutletIngredientId,
        movement_type: "transfer_out",
        qty_delta: -item.qty,
        stock_before: item.sourceBefore,
        stock_after: item.sourceAfter,
        unit_cost: item.unitCost,
        total_cost: item.subtotal,
        location: "Gudang Utama",
        reference_type: "warehouse_transfer",
        reference_id: transferId,
        reference_no: transferNo,
        notes: `Kirim mutasi ke ${targetLabel} (menunggu konfirmasi)`,
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    }
  }

  await Promise.all([
    ...updateTasks,
    centralMovements.length > 0
      ? admin.from("central_stock_movements").insert(centralMovements)
      : Promise.resolve({ error: null }),
    outletMovements.length > 0
      ? admin.from("stock_movements").insert(outletMovements)
      : Promise.resolve({ error: null }),
  ]);

  // Jika pengiriman berasal dari Request Barang outlet, tandai request sudah diproses & dikirim
  if (data.requestId) {
    await admin
      .from("outlet_stock_requests")
      .update({
        status: "approved_transfer",
        transfer_id: transferId,
        processed_by: staff.userId,
        processed_by_name: staff.fullName,
        processed_at: new Date().toISOString(),
      })
      .eq("id", data.requestId)
      .eq("status", "pending");
  }

  revalidateDistributionPaths();
  return {
    ok: true,
    message: `Mutasi ${transferNo} dikirim ke ${targetLabel}. Notifikasi konfirmasi telah muncul di tujuan.`,
  };
}

// ============================================================================
// 2. KONFIRMASI PENERIMAAN / PENOLAKAN MUTASI DI TUJUAN
// ============================================================================

const respondTransferSchema = z.object({
  transferId: z.string().uuid("ID mutasi tidak valid."),
  decision: z.enum(["receive", "reject"]),
  rejectionReason: z.string().trim().max(300).optional(),
});

export async function respondWarehouseTransferAction(
  rawInput: z.infer<typeof respondTransferSchema>
): Promise<ActionResult> {
  const parsed = respondTransferSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Permintaan tidak valid.",
    };
  }

  const { transferId, decision, rejectionReason } = parsed.data;
  if (
    decision === "reject" &&
    (!rejectionReason || rejectionReason.trim().length < 5)
  ) {
    return {
      ok: false,
      message: "Alasan penolakan barang wajib diisi minimal 5 karakter.",
    };
  }

  const staff = await requireStaffRole(["owner", "warehouse", "cashier"]);
  const admin = createSupabaseAdminClient();

  const { data: trf } = await admin
    .from("warehouse_transfers")
    .select("*")
    .eq("id", transferId)
    .maybeSingle();

  if (!trf) {
    return { ok: false, message: "Dokumen mutasi tidak ditemukan." };
  }
  const requiredPerm =
    trf.target_type === "central" ? "gudang_distribusi" : "inventory_transfer";
  if (!hasUserPermission(staff.role, staff.customPermissions, requiredPerm)) {
    return {
      ok: false,
      message:
        "Anda tidak memiliki izin memverifikasi mutasi barang di tujuan ini.",
    };
  }
  if (trf.status !== "pending_receipt") {
    return {
      ok: false,
      message: `Mutasi ${trf.transfer_no} sudah berstatus ${trf.status} sebelumnya.`,
    };
  }

  // Validasi wewenang penerima sesuai entitas tujuan
  if (trf.target_type === "central") {
    const canCentral =
      staff.role === "owner" ||
      Boolean(staff.customPermissions?.gudang_umum ?? staff.role === "warehouse");
    if (!canCentral) {
      return {
        ok: false,
        message: "Hanya Owner atau Staf Gudang Umum yang dapat memproses penerimaan pusat.",
      };
    }
  } else if (
    staff.role !== "owner" &&
    trf.target_outlet_id !== staff.outletId
  ) {
    return {
      ok: false,
      message: "Mutasi ini ditujukan untuk outlet lain.",
    };
  }

  const nowIso = new Date().toISOString();
  const nextStatus = decision === "receive" ? "received" : "rejected";

  const { data: lockedTrf, error: lockErr } = await admin
    .from("warehouse_transfers")
    .update({
      status: nextStatus,
      rejection_reason: decision === "reject" ? rejectionReason?.trim() : null,
      responded_by: staff.userId,
      responded_by_name: staff.fullName,
      responded_at: nowIso,
    })
    .eq("id", transferId)
    .eq("status", "pending_receipt")
    .select("id")
    .maybeSingle();

  if (lockErr || !lockedTrf) {
    return {
      ok: false,
      message:
        lockErr?.message ??
        "Mutasi ini baru saja dikonfirmasi oleh pengguna lain.",
    };
  }

  const { data: trfItems } = await admin
    .from("warehouse_transfer_items")
    .select("*")
    .eq("transfer_id", transferId);

  const items = (trfItems ?? []) as WarehouseTransferItemRow[];

  if (decision === "receive") {
    const centralTargetIds = Array.from(
      new Set(
        items
          .map((i) => i.central_ingredient_id)
          .filter((v): v is string => Boolean(v))
      )
    );
    const outletTargetIds = Array.from(
      new Set(
        items
          .map((i) => i.target_outlet_ingredient_id)
          .filter((v): v is string => Boolean(v))
      )
    );
    const shouldSyncCentralPricingToOutlet =
      trf.source_type === "central" &&
      trf.target_type === "outlet" &&
      centralTargetIds.length > 0;

    const [{ data: dbCentralIngs }, { data: dbOutletIngs }, { data: dbCentralPricing }] =
      await Promise.all([
        trf.target_type === "central" && centralTargetIds.length > 0
          ? admin
              .from("central_ingredients")
              .select("id, current_stock, unit_cost")
              .in("id", centralTargetIds)
          : Promise.resolve({ data: [] }),
        trf.target_type === "outlet" && outletTargetIds.length > 0
          ? admin
              .from("ingredients")
              .select("id, current_stock, unit_cost, storage_stock")
              .in("id", outletTargetIds)
          : Promise.resolve({ data: [] }),
        shouldSyncCentralPricingToOutlet
          ? admin
              .from("central_ingredients")
              .select(
                "id, selling_price, purchase_price, purchase_discount, shipping_cost, ppn_amount, max_stock, loss_tolerance_percent"
              )
              .in("id", centralTargetIds)
          : Promise.resolve({ data: [] }),
      ]);

    const cPricingMap = new Map(
      (dbCentralPricing ?? []).map((r) => [
        String(r.id),
        {
          selling_price: Number(r.selling_price ?? 0),
          purchase_price: Number(r.purchase_price ?? 0),
          purchase_discount: Number(r.purchase_discount ?? 0),
          shipping_cost: Number(r.shipping_cost ?? 0),
          ppn_amount: Number(r.ppn_amount ?? 0),
          max_stock: r.max_stock != null ? Number(r.max_stock) : null,
          loss_tolerance_percent:
            r.loss_tolerance_percent != null
              ? Number(r.loss_tolerance_percent)
              : null,
        },
      ])
    );

    const cIngMap = new Map(
      (dbCentralIngs ?? []).map((r) => [
        String(r.id),
        {
          current_stock: Number(r.current_stock ?? 0),
          unit_cost: Number(r.unit_cost ?? 0),
        },
      ])
    );
    const oIngMap = new Map(
      (dbOutletIngs ?? []).map((r) => [
        String(r.id),
        {
          current_stock: Number(r.current_stock ?? 0),
          unit_cost: Number(r.unit_cost ?? 0),
          storage_stock: r.storage_stock as IngredientStorageStock | null,
        },
      ])
    );

    const updatePromises: Array<PromiseLike<unknown>> = [];
    const centralMovements: Array<Record<string, unknown>> = [];
    const outletMovements: Array<Record<string, unknown>> = [];

    for (const item of items) {
      const qty = roundStockQty(Number(item.qty ?? 0));
      const unitCost = Number(item.unit_cost ?? 0);

      if (trf.target_type === "central" && item.central_ingredient_id) {
        const cIng = cIngMap.get(item.central_ingredient_id);
        if (!cIng) continue;

        const before = cIng.current_stock;
        const after = computeStockAfterDelta(before, qty);
        const nextCost = calculateWeightedAverageUnitCost({
          existingQty: before,
          existingUnitCost: cIng.unit_cost,
          incomingQty: qty,
          incomingUnitCost: unitCost,
        });
        cIng.current_stock = after;
        cIng.unit_cost = nextCost;

        updatePromises.push(
          admin
            .from("central_ingredients")
            .update({
              current_stock: after,
              unit_cost: nextCost,
              updated_by: staff.userId,
            })
            .eq("id", item.central_ingredient_id)
        );

        centralMovements.push({
          central_ingredient_id: item.central_ingredient_id,
          movement_type: "transfer_in",
          qty_delta: qty,
          stock_before: before,
          stock_after: after,
          unit_cost: unitCost,
          total_cost: Number(item.subtotal ?? 0),
          reference_type: "warehouse_transfer",
          reference_id: transferId,
          reference_no: String(trf.transfer_no),
          notes: `Diterima dari ${trf.source_label}`,
          created_by: staff.userId,
          created_by_name: staff.fullName,
        });
      } else if (
        trf.target_type === "outlet" &&
        item.target_outlet_ingredient_id &&
        trf.target_outlet_id
      ) {
        const tIng = oIngMap.get(item.target_outlet_ingredient_id);
        if (!tIng) continue;

        const applied = applyLocationStockDelta({
          currentStock: tIng.current_stock,
          storageStock: tIng.storage_stock,
          location: "Gudang Utama",
          qtyDelta: qty,
        });
        if (!applied.ok) continue;

        const nextCost = calculateWeightedAverageUnitCost({
          existingQty: applied.stockBefore,
          existingUnitCost: tIng.unit_cost,
          incomingQty: qty,
          incomingUnitCost: unitCost,
        });
        tIng.current_stock = applied.stockAfter;
        tIng.storage_stock = applied.storageStock;
        tIng.unit_cost = nextCost;

        const cPricing = item.central_ingredient_id
          ? cPricingMap.get(item.central_ingredient_id)
          : undefined;

        const ingUpdatePayload: Record<string, unknown> = {
          current_stock: applied.stockAfter,
          storage_stock: applied.storageStock,
          unit_cost: nextCost,
        };
        if (cPricing) {
          if (cPricing.selling_price > 0) {
            ingUpdatePayload.selling_price = cPricing.selling_price;
          }
          if (cPricing.purchase_price > 0) {
            ingUpdatePayload.purchase_price = cPricing.purchase_price;
          }
          if (cPricing.purchase_discount > 0) {
            ingUpdatePayload.purchase_discount = cPricing.purchase_discount;
          }
          if (cPricing.shipping_cost > 0) {
            ingUpdatePayload.shipping_cost = cPricing.shipping_cost;
          }
          if (cPricing.ppn_amount > 0) {
            ingUpdatePayload.ppn_amount = cPricing.ppn_amount;
          }
          if (cPricing.max_stock !== null) {
            ingUpdatePayload.max_stock = cPricing.max_stock;
          }
          if (cPricing.loss_tolerance_percent !== null) {
            ingUpdatePayload.loss_tolerance_percent =
              cPricing.loss_tolerance_percent;
          }
        }

        updatePromises.push(
          admin
            .from("ingredients")
            .update(ingUpdatePayload)
            .eq("id", item.target_outlet_ingredient_id)
        );

        const roundedProdQty = Math.max(0, Math.round(applied.stockAfter));
        const prodUpdatePayload: Record<string, unknown> = {
          stock_qty: roundedProdQty,
          is_available: roundedProdQty > 0,
          cogs_estimate: Math.round(nextCost),
        };
        if (cPricing && cPricing.selling_price > 0) {
          prodUpdatePayload.price = cPricing.selling_price;
        }
        updatePromises.push(
          admin
            .from("products")
            .update(prodUpdatePayload)
            .eq("outlet_id", String(trf.target_outlet_id))
            .eq("linked_ingredient_id", item.target_outlet_ingredient_id)
            .is("deleted_at", null)
        );

        outletMovements.push({
          outlet_id: String(trf.target_outlet_id),
          ingredient_id: item.target_outlet_ingredient_id,
          movement_type: "transfer_in",
          qty_delta: qty,
          stock_before: applied.stockBefore,
          stock_after: applied.stockAfter,
          unit_cost: unitCost,
          total_cost: Number(item.subtotal ?? 0),
          location: "Gudang Utama",
          reference_type: "warehouse_transfer",
          reference_id: transferId,
          reference_no: String(trf.transfer_no),
          notes: `Diterima dari ${trf.source_label}`,
          created_by: staff.userId,
          created_by_name: staff.fullName,
        });
      }
    }

    await Promise.all([
      ...updatePromises,
      centralMovements.length > 0
        ? admin.from("central_stock_movements").insert(centralMovements)
        : Promise.resolve({ error: null }),
      outletMovements.length > 0
        ? admin.from("stock_movements").insert(outletMovements)
        : Promise.resolve({ error: null }),
    ]);

    // Catat perpindahan nilai persediaan antar entitas di Jurnal Akuntansi jika bernilai > 0
    const totalVal = Number(trf.total_value ?? 0);
    if (totalVal > 0) {
      if (trf.source_type === "central" && trf.target_outlet_id) {
        await admin.from("accounting_journals").insert([
          {
            outlet_id: null,
            warehouse_scope: "central",
            journal_no: makeDistDocNo("JV-TRF-OUT"),
            entry_date: toWibDateString(),
            description: `Mutasi Keluar ${trf.transfer_no}: Gudang Umum -> ${trf.target_label}`,
            debit_account: `Piutang / Alokasi ${trf.target_label}`,
            credit_account: "Persediaan Gudang Umum",
            amount: totalVal,
            source_type: "warehouse_transfer",
            reference_id: transferId,
            created_by: staff.userId,
            created_by_name: staff.fullName,
          },
          {
            outlet_id: String(trf.target_outlet_id),
            warehouse_scope: "outlet",
            journal_no: makeDistDocNo("JV-TRF-IN"),
            entry_date: toWibDateString(),
            description: `Penerimaan Mutasi ${trf.transfer_no} dari Gudang Umum`,
            debit_account: "Persediaan Bahan Baku",
            credit_account: "Alokasi Gudang Umum",
            amount: totalVal,
            source_type: "warehouse_transfer",
            reference_id: transferId,
            created_by: staff.userId,
            created_by_name: staff.fullName,
          },
        ]);
      } else if (
        trf.source_type === "outlet" &&
        trf.source_outlet_id &&
        trf.target_type === "outlet" &&
        trf.target_outlet_id
      ) {
        await admin.from("accounting_journals").insert([
          {
            outlet_id: String(trf.source_outlet_id),
            warehouse_scope: "outlet",
            journal_no: makeDistDocNo("JV-TRF-A"),
            entry_date: toWibDateString(),
            description: `Mutasi Keluar ${trf.transfer_no} ke ${trf.target_label}`,
            debit_account: `Piutang Mutasi ${trf.target_label}`,
            credit_account: "Persediaan Bahan Baku",
            amount: totalVal,
            source_type: "warehouse_transfer",
            reference_id: transferId,
            created_by: staff.userId,
            created_by_name: staff.fullName,
          },
          {
            outlet_id: String(trf.target_outlet_id),
            warehouse_scope: "outlet",
            journal_no: makeDistDocNo("JV-TRF-B"),
            entry_date: toWibDateString(),
            description: `Mutasi Masuk ${trf.transfer_no} dari ${trf.source_label}`,
            debit_account: "Persediaan Bahan Baku",
            credit_account: `Hutang Mutasi ${trf.source_label}`,
            amount: totalVal,
            source_type: "warehouse_transfer",
            reference_id: transferId,
            created_by: staff.userId,
            created_by_name: staff.fullName,
          },
        ]);
      }
    }

    revalidateDistributionPaths();
    return {
      ok: true,
      message: `Mutasi ${trf.transfer_no} berhasil DITERIMA. Stok & Kartu Stok tujuan telah bertambah.`,
    };
  }

  // DECISION = REJECT: Kembalikan stok ke pengirim secara batch & catat Kartu Stok retur tolakan
  const rejectCentralIds = Array.from(
    new Set(
      items
        .map((i) => i.central_ingredient_id)
        .filter((v): v is string => Boolean(v))
    )
  );
  const rejectOutletIds = Array.from(
    new Set(
      items
        .map((i) => i.source_outlet_ingredient_id)
        .filter((v): v is string => Boolean(v))
    )
  );

  const [{ data: srcCentralRows }, { data: srcOutletRows }] = await Promise.all([
    trf.source_type === "central" && rejectCentralIds.length > 0
      ? admin
          .from("central_ingredients")
          .select("id, current_stock")
          .in("id", rejectCentralIds)
      : Promise.resolve({ data: [] }),
    trf.source_type === "outlet" && rejectOutletIds.length > 0
      ? admin
          .from("ingredients")
          .select("id, current_stock, storage_stock")
          .in("id", rejectOutletIds)
      : Promise.resolve({ data: [] }),
  ]);

  const srcCentralMap = new Map(
    (srcCentralRows ?? []).map((r) => [
      String(r.id),
      { current_stock: Number(r.current_stock ?? 0) },
    ])
  );
  const srcOutletMap = new Map(
    (srcOutletRows ?? []).map((r) => [
      String(r.id),
      {
        current_stock: Number(r.current_stock ?? 0),
        storage_stock: r.storage_stock as IngredientStorageStock | null,
      },
    ])
  );

  const rejectUpdates: Array<PromiseLike<unknown>> = [];
  const rejectCentralMovs: Array<Record<string, unknown>> = [];
  const rejectOutletMovs: Array<Record<string, unknown>> = [];

  for (const item of items) {
    const qty = roundStockQty(Number(item.qty ?? 0));
    if (trf.source_type === "central" && item.central_ingredient_id) {
      const cIng = srcCentralMap.get(item.central_ingredient_id);
      if (!cIng) continue;

      const before = cIng.current_stock;
      const after = computeStockAfterDelta(before, qty);
      cIng.current_stock = after;

      rejectUpdates.push(
        admin
          .from("central_ingredients")
          .update({ current_stock: after, updated_by: staff.userId })
          .eq("id", item.central_ingredient_id)
      );

      rejectCentralMovs.push({
        central_ingredient_id: item.central_ingredient_id,
        movement_type: "transfer_reject_return",
        qty_delta: qty,
        stock_before: before,
        stock_after: after,
        unit_cost: Number(item.unit_cost ?? 0),
        total_cost: Number(item.subtotal ?? 0),
        reference_type: "warehouse_transfer",
        reference_id: transferId,
        reference_no: String(trf.transfer_no),
        notes: `Ditolak oleh ${trf.target_label}: ${rejectionReason?.trim()}`,
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    } else if (
      trf.source_type === "outlet" &&
      item.source_outlet_ingredient_id &&
      trf.source_outlet_id
    ) {
      const sIng = srcOutletMap.get(item.source_outlet_ingredient_id);
      if (!sIng) continue;

      const applied = applyLocationStockDelta({
        currentStock: sIng.current_stock,
        storageStock: sIng.storage_stock,
        location: "Gudang Utama",
        qtyDelta: qty,
      });
      if (!applied.ok) continue;

      sIng.current_stock = applied.stockAfter;
      sIng.storage_stock = applied.storageStock;

      rejectUpdates.push(
        admin
          .from("ingredients")
          .update({
            current_stock: applied.stockAfter,
            storage_stock: applied.storageStock,
          })
          .eq("id", item.source_outlet_ingredient_id)
      );

      rejectOutletMovs.push({
        outlet_id: String(trf.source_outlet_id),
        ingredient_id: item.source_outlet_ingredient_id,
        movement_type: "transfer_reject_return",
        qty_delta: qty,
        stock_before: applied.stockBefore,
        stock_after: applied.stockAfter,
        unit_cost: Number(item.unit_cost ?? 0),
        total_cost: Number(item.subtotal ?? 0),
        location: "Gudang Utama",
        reference_type: "warehouse_transfer",
        reference_id: transferId,
        reference_no: String(trf.transfer_no),
        notes: `Ditolak oleh ${trf.target_label}: ${rejectionReason?.trim()}`,
        created_by: staff.userId,
        created_by_name: staff.fullName,
      });
    }
  }

  await Promise.all([
    ...rejectUpdates,
    rejectCentralMovs.length > 0
      ? admin.from("central_stock_movements").insert(rejectCentralMovs)
      : Promise.resolve({ error: null }),
    rejectOutletMovs.length > 0
      ? admin.from("stock_movements").insert(rejectOutletMovs)
      : Promise.resolve({ error: null }),
  ]);

  revalidateDistributionPaths();
  return {
    ok: true,
    message: `Mutasi ${trf.transfer_no} DITOLAK. Stok otomatis dikembalikan ke ${trf.source_label}.`,
  };
}

// ============================================================================
// 3. REQUEST BARANG OUTLET -> GUDANG UMUM
// ============================================================================

const createStockRequestSchema = z.object({
  outletId: z.string().uuid().optional(),
  priority: z.enum(["normal", "urgent"]).default("normal"),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        centralIngredientId: z.string().uuid(),
        qtyRequested: z.number().positive("Jumlah permintaan harus > 0."),
      })
    )
    .min(1, "Pilih minimal 1 barang yang direquest."),
});

export async function createOutletStockRequestAction(
  rawInput: z.infer<typeof createStockRequestSchema>
): Promise<ActionResult> {
  const parsed = createStockRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data request tidak valid.",
    };
  }

  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory_request"
  );
  const admin = createSupabaseAdminClient();
  const data = parsed.data;

  const outletId =
    data.outletId && staff.role === "owner"
      ? data.outletId
      : resolveWritableOutletId({
          role: staff.role,
          assignedOutletId: staff.outletId,
          selectedOutletId: staff.selectedOutletId,
        });

  if (!outletId) {
    return {
      ok: false,
      message: "Pilih outlet aktif terlebih dahulu sebelum membuat request barang.",
    };
  }

  const [{ data: outlet }, { data: centralIngs }, { data: mappings }] =
    await Promise.all([
      admin.from("outlets").select("id, name").eq("id", outletId).maybeSingle(),
      admin
        .from("central_ingredients")
        .select("id, name, unit")
        .in(
          "id",
          data.items.map((i) => i.centralIngredientId)
        )
        .is("deleted_at", null),
      admin
        .from("central_outlet_item_mappings")
        .select("central_ingredient_id, outlet_ingredient_id")
        .eq("outlet_id", outletId)
        .is("deleted_at", null),
    ]);

  if (!outlet) {
    return { ok: false, message: "Outlet tidak ditemukan." };
  }

  const centralMap = new Map(
    (centralIngs ?? []).map((i) => [
      String(i.id),
      { name: String(i.name), unit: String(i.unit) },
    ])
  );
  const mapByCentral = new Map(
    (mappings ?? []).map((m) => [
      String(m.central_ingredient_id),
      String(m.outlet_ingredient_id),
    ])
  );

  const reqNo = makeDistDocNo("REQ");
  const { data: createdReq, error: reqErr } = await admin
    .from("outlet_stock_requests")
    .insert({
      request_no: reqNo,
      outlet_id: outletId,
      outlet_name_snapshot: String(outlet.name),
      status: "pending",
      priority: data.priority,
      notes: data.notes || null,
      requested_by: staff.userId,
      requested_by_name: staff.fullName,
    })
    .select("id")
    .single();

  if (reqErr || !createdReq) {
    return {
      ok: false,
      message: formatCentralSchemaHint(
        reqErr?.message ?? "Gagal mengirim request barang."
      ),
    };
  }

  const reqItemsPayload = data.items
    .map((item) => {
      const c = centralMap.get(item.centralIngredientId);
      if (!c) return null;
      return {
        request_id: String(createdReq.id),
        central_ingredient_id: item.centralIngredientId,
        outlet_ingredient_id: mapByCentral.get(item.centralIngredientId) ?? null,
        item_name_snapshot: c.name,
        unit: c.unit,
        qty_requested: roundStockQty(item.qtyRequested),
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  await admin.from("outlet_stock_request_items").insert(reqItemsPayload);

  revalidateDistributionPaths();
  return {
    ok: true,
    message: `Request barang ${reqNo} berhasil dikirim ke Gudang Umum.`,
  };
}

export async function rejectOutletStockRequestAction(params: {
  requestId: string;
  rejectionReason: string;
}): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(params.requestId).success) {
    return { ok: false, message: "ID request tidak valid." };
  }
  if (!params.rejectionReason || params.rejectionReason.trim().length < 5) {
    return { ok: false, message: "Alasan penolakan minimal 5 karakter." };
  }

  const staff = await requireStaffRole(["owner", "warehouse"], "gudang_distribusi");
  const admin = createSupabaseAdminClient();

  const { data: updated, error } = await admin
    .from("outlet_stock_requests")
    .update({
      status: "rejected",
      rejection_reason: params.rejectionReason.trim(),
      processed_by: staff.userId,
      processed_by_name: staff.fullName,
      processed_at: new Date().toISOString(),
    })
    .eq("id", params.requestId)
    .eq("status", "pending")
    .select("request_no")
    .maybeSingle();

  if (error || !updated) {
    return {
      ok: false,
      message: error?.message ?? "Request tidak ditemukan atau sudah diproses.",
    };
  }

  revalidateDistributionPaths();
  return {
    ok: true,
    message: `Request ${updated.request_no} berhasil ditolak.`,
  };
}

const quickRequestOutletIngredientSchema = z.object({
  outletIngredientId: z.string().uuid("ID barang outlet tidak valid."),
  qtyRequested: z.number().positive("Jumlah request harus > 0."),
  priority: z.enum(["normal", "urgent"]).default("normal"),
  notes: z.string().trim().max(300).optional(),
});

export async function requestOutletIngredientToCentralAction(
  rawInput: z.input<typeof quickRequestOutletIngredientSchema>
): Promise<ActionResult> {
  const parsed = quickRequestOutletIngredientSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data request barang tidak valid.",
    };
  }

  const staff = await requireStaffRole(
    ["owner", "warehouse", "cashier"],
    "inventory_request"
  );
  const admin = createSupabaseAdminClient();
  const outletId = resolveWritableOutletId({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
  });

  if (!outletId) {
    return {
      ok: false,
      message:
        "Pilih outlet aktif terlebih dahulu sebelum membuat request barang.",
    };
  }

  const [{ data: outlet }, { data: outletIng }, { data: mapping }] =
    await Promise.all([
      admin.from("outlets").select("id, name").eq("id", outletId).maybeSingle(),
      admin
        .from("ingredients")
        .select("id, name, unit")
        .eq("id", parsed.data.outletIngredientId)
        .eq("outlet_id", outletId)
        .is("deleted_at", null)
        .maybeSingle(),
      admin
        .from("central_outlet_item_mappings")
        .select("central_ingredient_id")
        .eq("outlet_id", outletId)
        .eq("outlet_ingredient_id", parsed.data.outletIngredientId)
        .is("deleted_at", null)
        .eq("is_active", true)
        .maybeSingle(),
    ]);

  if (!outlet || !outletIng) {
    return { ok: false, message: "Barang outlet tidak ditemukan." };
  }

  let centralIngredientId = mapping?.central_ingredient_id
    ? String(mapping.central_ingredient_id)
    : null;

  if (!centralIngredientId) {
    const { data: centralCandidates } = await admin
      .from("central_ingredients")
      .select("id, name, unit")
      .ilike("name", String(outletIng.name).trim())
      .is("deleted_at", null)
      .eq("is_active", true);

    const exactUnitMatch = (centralCandidates ?? []).find(
      (c) =>
        String(c.unit).trim().toLowerCase() ===
        String(outletIng.unit).trim().toLowerCase()
    );
    const fallbackMatch = exactUnitMatch ?? (centralCandidates ?? [])[0];
    if (fallbackMatch) {
      centralIngredientId = String(fallbackMatch.id);
    }
  }

  if (!centralIngredientId) {
    return {
      ok: false,
      message: `Barang "${outletIng.name}" belum dipetakan ke Master Barang Gudang Umum. Petakan dulu di Gudang Umum atau pilih barang dari katalog di bawah.`,
    };
  }

  const reqNo = makeDistDocNo("REQ");
  const { data: createdReq, error: reqErr } = await admin
    .from("outlet_stock_requests")
    .insert({
      request_no: reqNo,
      outlet_id: outletId,
      outlet_name_snapshot: String(outlet.name),
      status: "pending",
      priority: parsed.data.priority,
      notes: parsed.data.notes?.trim() || null,
      requested_by: staff.userId,
      requested_by_name: staff.fullName,
    })
    .select("id")
    .single();

  if (reqErr || !createdReq) {
    return {
      ok: false,
      message: formatCentralSchemaHint(
        reqErr?.message ?? "Gagal mengirim request barang."
      ),
    };
  }

  const { error: itemErr } = await admin
    .from("outlet_stock_request_items")
    .insert({
      request_id: String(createdReq.id),
      central_ingredient_id: centralIngredientId,
      outlet_ingredient_id: String(outletIng.id),
      item_name_snapshot: String(outletIng.name),
      unit: String(outletIng.unit),
      qty_requested: roundStockQty(parsed.data.qtyRequested),
    });

  if (itemErr) {
    return {
      ok: false,
      message: formatCentralSchemaHint(itemErr.message),
    };
  }

  revalidateDistributionPaths();
  return {
    ok: true,
    message: `Request ${outletIng.name} (${roundStockQty(parsed.data.qtyRequested)} ${outletIng.unit}) nomor ${reqNo} berhasil dikirim ke Gudang Umum.`,
  };
}
