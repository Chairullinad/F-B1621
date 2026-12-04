"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import {
  formatOrderDestinationLabel,
  splitKitchenBatchItems,
} from "@/lib/order-display";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  OrderStatus,
  OrderType,
  UserRole,
} from "@/lib/types/database";
import type { OrderReceiptDetail } from "@/server/cashier";
import { requireStaffRole, type ActionResult } from "@/server/auth";
import { broadcastOutletOrderChange } from "@/server/realtime-broadcast";

// ============================================================================
// ZOD SCHEMAS (Validasi Server sesuai AGENTS.md)
// ============================================================================

const transitionOrderStatusSchema = z.object({
  orderId: z.string().uuid("ID order tidak valid."),
  expectedVersion: z.number().int().min(1),
});

// ============================================================================
// TYPES (Tanpa Harga atau Data Pembayaran sesuai PRD 5.8 & 5.9)
// ============================================================================

export interface OperationalTicketItemView {
  id: string;
  productName: string;
  qty: number;
  note: string | null;
  kitchenBatch?: number;
}

export interface KitchenTicketView {
  id: string;
  orderNo: string;
  orderType: OrderType;
  tableNo: number | null;
  tableName: string;
  isOpenBill: boolean;
  currentKitchenBatch: number;
  status: Extract<OrderStatus, "paid" | "ready" | "cancelled">;
  cookingStartedAt: string | null;
  version: number;
  paidAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  items: OperationalTicketItemView[];
}

export interface KitchenWorkspaceData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
  };
  paidTickets: KitchenTicketView[];
  readyCount: number;
  recentCancelledPaidTickets: KitchenTicketView[];
}

export interface WaiterTicketView {
  id: string;
  orderNo: string;
  orderType: OrderType;
  tableNo: number | null;
  tableName: string;
  isOpenBill: boolean;
  currentKitchenBatch: number;
  version: number;
  paidAt: string | null;
  readyAt: string;
  items: OperationalTicketItemView[];
}

export interface WaiterWorkspaceData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
  };
  readyTickets: WaiterTicketView[];
}

async function applyOperationalAuditContext(
  allowedRoles: ReadonlyArray<UserRole>,
  reason: string
) {
  const staff = await requireStaffRole(allowedRoles);
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "operational-browser";

  const admin = createSupabaseAdminClient();
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: reason,
  });

  return { staff, admin, ip, device };
}

function isMissingOpenBillSchemaError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("customer_name") ||
    lower.includes("is_open_bill") ||
    lower.includes("open_bill_kitchen_status") ||
    lower.includes("current_kitchen_batch") ||
    lower.includes("kitchen_batch")
  );
}

/**
 * Mengambil seluruh tiket untuk Layar Dapur (/dapur):
 * - Order berstatus PAID (scan QR meja yang sudah dibayar / order manual langsung bayar)
 * - Order Open Bill (`is_open_bill = true`, status PENDING) yang sedang dalam antrean / dimasak
 * - Order yang sudah sempat masuk dapur namun dibatalkan kasir dalam 30 menit terakhir
 * - TIDAK menyertakan harga satuan, subtotal, total, atau metode pembayaran (PRD 5.8).
 */
export async function getKitchenWorkspaceData(): Promise<KitchenWorkspaceData> {
  const staff = await requireStaffRole(["owner", "kitchen", "cashier"], "dapur");
  const admin = createSupabaseAdminClient();

  const thirtyMinsAgoIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const baseKitchenCols =
    "id, order_no, order_type, table_id, status, cooking_started_at, version, paid_at, created_at, cancelled_at, cancel_reason";
  const openBillKitchenCols = `${baseKitchenCols}, customer_name, is_open_bill, open_bill_kitchen_status, current_kitchen_batch`;

  const [paidResPrimary, readyCountResPrimary, cancelledResPrimary, tablesRes] =
    await Promise.all([
      admin
        .from("orders")
        .select(openBillKitchenCols)
        .eq("outlet_id", staff.outletId)
        .or(
          "status.eq.paid,and(status.eq.pending,is_open_bill.eq.true,open_bill_kitchen_status.in.(new,cooking))"
        )
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("outlet_id", staff.outletId)
        .or(
          "status.eq.ready,and(status.eq.pending,is_open_bill.eq.true,open_bill_kitchen_status.eq.ready)"
        )
        .is("deleted_at", null),
      admin
        .from("orders")
        .select(openBillKitchenCols)
        .eq("outlet_id", staff.outletId)
        .eq("status", "cancelled")
        .or("paid_at.not.is.null,is_open_bill.eq.true")
        .gte("cancelled_at", thirtyMinsAgoIso)
        .is("deleted_at", null)
        .order("cancelled_at", { ascending: false }),
      admin
        .from("tables")
        .select("id, table_no, name")
        .eq("outlet_id", staff.outletId),
    ]);

  let paidResData = paidResPrimary.data as Array<Record<string, unknown>> | null;
  let readyCount = readyCountResPrimary.count ?? 0;
  let cancelledResData = cancelledResPrimary.data as Array<
    Record<string, unknown>
  > | null;

  if (
    paidResPrimary.error &&
    isMissingOpenBillSchemaError(paidResPrimary.error.message)
  ) {
    const [paidFallback, readyFallback, cancelledFallback] = await Promise.all([
      admin
        .from("orders")
        .select(baseKitchenCols)
        .eq("outlet_id", staff.outletId)
        .eq("status", "paid")
        .is("deleted_at", null)
        .order("paid_at", { ascending: true }),
      admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("outlet_id", staff.outletId)
        .eq("status", "ready")
        .is("deleted_at", null),
      admin
        .from("orders")
        .select(baseKitchenCols)
        .eq("outlet_id", staff.outletId)
        .eq("status", "cancelled")
        .not("paid_at", "is", null)
        .gte("cancelled_at", thirtyMinsAgoIso)
        .is("deleted_at", null)
        .order("cancelled_at", { ascending: false }),
    ]);
    paidResData = paidFallback.data as Array<Record<string, unknown>> | null;
    readyCount = readyFallback.count ?? 0;
    cancelledResData = cancelledFallback.data as Array<
      Record<string, unknown>
    > | null;
  }

  const tableMap = new Map<string, { tableNo: number; name: string }>();
  for (const t of tablesRes.data ?? []) {
    tableMap.set(String(t.id), {
      tableNo: Number(t.table_no),
      name: String(t.name),
    });
  }

  const sortedPaidRows = [...(paidResData ?? [])].sort((a, b) => {
    const ta = Date.parse(String(a.paid_at ?? a.created_at ?? "")) || 0;
    const tb = Date.parse(String(b.paid_at ?? b.created_at ?? "")) || 0;
    return ta - tb;
  });

  const allRawOrders = [...sortedPaidRows, ...(cancelledResData ?? [])];
  const orderIds = allRawOrders.map((o) => String(o.id));

  // Hanya ambil id, order_id, product_name, qty, note, kitchen_batch (TANPA unit_price / line_total)
  let rawItemsData: Array<Record<string, unknown>> = [];
  if (orderIds.length > 0) {
    const itemsRes = await admin
      .from("order_items")
      .select("id, order_id, product_name, qty, note, kitchen_batch")
      .in("order_id", orderIds)
      .order("created_at", { ascending: true });
    if (
      itemsRes.error &&
      isMissingOpenBillSchemaError(itemsRes.error.message)
    ) {
      const legacyItems = await admin
        .from("order_items")
        .select("id, order_id, product_name, qty, note")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true });
      rawItemsData = (legacyItems.data ?? []) as Array<Record<string, unknown>>;
    } else {
      rawItemsData = (itemsRes.data ?? []) as Array<Record<string, unknown>>;
    }
  }

  const itemsByOrder = new Map<string, OperationalTicketItemView[]>();
  for (const item of rawItemsData) {
    const orderId = String(item.order_id);
    const list = itemsByOrder.get(orderId) ?? [];
    list.push({
      id: String(item.id),
      productName: String(item.product_name),
      qty: Number(item.qty),
      note: (item.note as string | null) ?? null,
      kitchenBatch: Number(item.kitchen_batch ?? 1),
    });
    itemsByOrder.set(orderId, list);
  }

  function mapKitchenTicket(raw: Record<string, unknown>): KitchenTicketView {
    const id = String(raw.id);
    const tableId = (raw.table_id as string | null) ?? null;
    const tbl = tableId ? tableMap.get(tableId) : undefined;
    const orderType = (raw.order_type as OrderType) ?? "dine_in";
    const isOpenBill = Boolean(raw.is_open_bill);
    return {
      id,
      orderNo: String(raw.order_no),
      orderType,
      tableNo: tbl?.tableNo ?? null,
      tableName: formatOrderDestinationLabel({
        orderType,
        tableName: tbl?.name ?? null,
        customerName: (raw.customer_name as string | null) ?? null,
      }),
      isOpenBill,
      currentKitchenBatch: Number(raw.current_kitchen_batch ?? 1),
      status:
        raw.status === "cancelled"
          ? "cancelled"
          : raw.status === "ready"
            ? "ready"
            : "paid",
      cookingStartedAt: (raw.cooking_started_at as string | null) ?? null,
      version: Number(raw.version ?? 1),
      paidAt: String(raw.paid_at ?? raw.created_at),
      cancelledAt: (raw.cancelled_at as string | null) ?? null,
      cancelReason: (raw.cancel_reason as string | null) ?? null,
      items: itemsByOrder.get(id) ?? [],
    };
  }

  return {
    staff: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
    },
    paidTickets: sortedPaidRows.map(mapKitchenTicket),
    readyCount,
    recentCancelledPaidTickets: (cancelledResData ?? []).map(mapKitchenTicket),
  };
}

/**
 * Server Action Dapur: Menandai order mulai dimasak (cooking_started_at).
 * Mendukung order PAID maupun Open Bill (PENDING, is_open_bill = true).
 */
export async function startOrderCookingAction(rawInput: {
  orderId: string;
}): Promise<ActionResult> {
  const parsed = z.object({ orderId: z.string().uuid() }).safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, message: "ID order tidak valid." };
  }

  const { staff, admin } = await applyOperationalAuditContext(
    ["owner", "kitchen", "cashier"],
    "Dapur menekan tombol Mulai Masak (Cooking)"
  );

  const { data: orderRow } = await admin
    .from("orders")
    .select("id, status, is_open_bill")
    .eq("id", parsed.data.orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const isPendingOpenBill =
    orderRow.status === "pending" && Boolean(orderRow.is_open_bill);
  if (orderRow.status !== "paid" && !isPendingOpenBill) {
    return {
      ok: false,
      message: "Order belum memenuhi syarat untuk mulai dimasak di Dapur.",
    };
  }

  const updatePayload: Record<string, unknown> = {
    cooking_started_at: new Date().toISOString(),
  };
  if (isPendingOpenBill) {
    updatePayload.open_bill_kitchen_status = "cooking";
  }

  const { error } = await admin
    .from("orders")
    .update(updatePayload)
    .eq("id", parsed.data.orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", String(orderRow.status));

  if (error) {
    return { ok: false, message: `Gagal memulai masak: ${error.message}` };
  }

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId: parsed.data.orderId,
    eventType: "order.cooking",
    status: String(orderRow.status),
  });

  revalidatePath("/dapur");
  revalidatePath("/kasir");
  return {
    ok: true,
    message: "Status tiket diubah menjadi Sedang Dimasak.",
  };
}

/**
 * Server Action Dapur: Menandai order menjadi READY (Siap Diantar).
 * Untuk order Open Bill yang masih PENDING, memperbarui `open_bill_kitchen_status = 'ready'`
 * sambil mempertahankan `status = 'pending'` agar masih bisa ditambah item & dibayar di Kasir.
 */
export async function markOrderReadyAction(rawInput: {
  orderId: string;
  expectedVersion: number;
}): Promise<ActionResult> {
  const parsed = transitionOrderStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Input tidak valid.",
    };
  }

  const { orderId, expectedVersion } = parsed.data;
  const { staff, admin, ip, device } = await applyOperationalAuditContext(
    ["owner", "kitchen", "cashier"],
    `Kitchen menandai pesanan siap diantar (READY)`
  );

  const { data: currentOrder } = await admin
    .from("orders")
    .select("id, order_no, status, is_open_bill")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!currentOrder) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const isPendingOpenBill =
    currentOrder.status === "pending" && Boolean(currentOrder.is_open_bill);
  if (currentOrder.status !== "paid" && !isPendingOpenBill) {
    return {
      ok: false,
      message:
        "Order ini sudah ditandai siap, belum dibayar (bukan Open Bill), atau telah dibatalkan.",
    };
  }

  const readyAtIso = new Date().toISOString();
  const readyUpdatePayload: Record<string, unknown> = {
    ready_at: readyAtIso,
  };
  if (isPendingOpenBill) {
    readyUpdatePayload.open_bill_kitchen_status = "ready";
  } else {
    readyUpdatePayload.status = "ready";
  }

  const { data: updated, error: updErr } = await admin
    .from("orders")
    .update(readyUpdatePayload)
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", String(currentOrder.status))
    .eq("version", expectedVersion)
    .select("id, order_no")
    .maybeSingle();

  if (updErr || !updated) {
    return {
      ok: false,
      message:
        updErr?.message ??
        "Order ini baru saja diubah oleh perangkat lain. Silakan muat ulang.",
    };
  }

  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.marked_ready_by_kitchen",
    entity: "orders",
    entity_id: orderId,
    before: { status: currentOrder.status, is_open_bill: Boolean(currentOrder.is_open_bill) },
    after: {
      status: isPendingOpenBill ? "pending" : "ready",
      open_bill_kitchen_status: isPendingOpenBill ? "ready" : null,
      ready_at: readyAtIso,
      ready_by_name: staff.fullName,
    },
    reason: `Dapur (${staff.fullName}) menandai ${isPendingOpenBill ? "Open Bill " : ""}Order #${updated.order_no} siap diantar (READY).`,
    prev_hash: "",
    hash: "",
  });

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.ready",
    status: isPendingOpenBill ? "pending" : "ready",
  });

  revalidatePath("/dapur");
  revalidatePath("/antar");
  revalidatePath("/kasir");

  return {
    ok: true,
    message: `Order #${updated.order_no} ditandai SIAP DIANTAR (READY) dan masuk ke Layar Pelayan.`,
  };
}

/**
 * Mengambil seluruh tiket untuk Layar Antar Pelayan (/antar):
 * - Order berstatus READY maupun Open Bill yang siap diantar (urut ready_at terlama ke terbaru)
 * - TIDAK menyertakan harga atau data pembayaran (PRD 5.9).
 */
export async function getWaiterWorkspaceData(): Promise<WaiterWorkspaceData> {
  const staff = await requireStaffRole(["owner", "waiter", "cashier", "kitchen"], "antar");
  const admin = createSupabaseAdminClient();

  const baseWaiterCols =
    "id, order_no, order_type, table_id, version, paid_at, ready_at, created_at";
  const openBillWaiterCols = `${baseWaiterCols}, customer_name, is_open_bill, open_bill_kitchen_status, current_kitchen_batch`;

  const [readyResPrimary, tablesRes] = await Promise.all([
    admin
      .from("orders")
      .select(openBillWaiterCols)
      .eq("outlet_id", staff.outletId)
      .or(
        "status.eq.ready,and(status.eq.pending,is_open_bill.eq.true,open_bill_kitchen_status.eq.ready)"
      )
      .is("deleted_at", null)
      .order("ready_at", { ascending: true }),
    admin
      .from("tables")
      .select("id, table_no, name")
      .eq("outlet_id", staff.outletId),
  ]);

  let rawOrders = (readyResPrimary.data ?? []) as Array<Record<string, unknown>>;
  if (
    readyResPrimary.error &&
    isMissingOpenBillSchemaError(readyResPrimary.error.message)
  ) {
    const legacyRes = await admin
      .from("orders")
      .select(baseWaiterCols)
      .eq("outlet_id", staff.outletId)
      .eq("status", "ready")
      .is("deleted_at", null)
      .order("ready_at", { ascending: true });
    rawOrders = (legacyRes.data ?? []) as Array<Record<string, unknown>>;
  }

  const tableMap = new Map<string, { tableNo: number; name: string }>();
  for (const t of tablesRes.data ?? []) {
    tableMap.set(String(t.id), {
      tableNo: Number(t.table_no),
      name: String(t.name),
    });
  }

  const orderIds = rawOrders.map((o) => String(o.id));

  let rawItemsData: Array<Record<string, unknown>> = [];
  if (orderIds.length > 0) {
    const itemsRes = await admin
      .from("order_items")
      .select("id, order_id, product_name, qty, note, kitchen_batch")
      .in("order_id", orderIds)
      .order("created_at", { ascending: true });
    if (
      itemsRes.error &&
      isMissingOpenBillSchemaError(itemsRes.error.message)
    ) {
      const legacyItems = await admin
        .from("order_items")
        .select("id, order_id, product_name, qty, note")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true });
      rawItemsData = (legacyItems.data ?? []) as Array<Record<string, unknown>>;
    } else {
      rawItemsData = (itemsRes.data ?? []) as Array<Record<string, unknown>>;
    }
  }

  const itemsByOrder = new Map<string, OperationalTicketItemView[]>();
  for (const item of rawItemsData) {
    const orderId = String(item.order_id);
    const list = itemsByOrder.get(orderId) ?? [];
    list.push({
      id: String(item.id),
      productName: String(item.product_name),
      qty: Number(item.qty),
      note: (item.note as string | null) ?? null,
      kitchenBatch: Number(item.kitchen_batch ?? 1),
    });
    itemsByOrder.set(orderId, list);
  }

  return {
    staff: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
    },
    readyTickets: rawOrders.map((raw) => {
      const id = String(raw.id);
      const tableId = (raw.table_id as string | null) ?? null;
      const tbl = tableId ? tableMap.get(tableId) : undefined;
      const orderType = (raw.order_type as OrderType) ?? "dine_in";
      return {
        id,
        orderNo: String(raw.order_no),
        orderType,
        tableNo: tbl?.tableNo ?? null,
        tableName: formatOrderDestinationLabel({
          orderType,
          tableName: tbl?.name ?? null,
          customerName: (raw.customer_name as string | null) ?? null,
        }),
        isOpenBill: Boolean(raw.is_open_bill),
        currentKitchenBatch: Number(raw.current_kitchen_batch ?? 1),
        version: Number(raw.version ?? 1),
        paidAt: (raw.paid_at as string | null) ?? null,
        readyAt: String(raw.ready_at ?? raw.created_at),
        items: itemsByOrder.get(id) ?? [],
      };
    }),
  };
}

/**
 * Server Action Pelayan: Menandai order READY menjadi SERVED (Sudah Diantar).
 * Untuk Open Bill yang masih PENDING, menandai `open_bill_kitchen_status = 'served'`
 * sambil menjaga `status = 'pending'` sampai kasir menerima pembayaran akhir.
 */
export async function markOrderServedAction(rawInput: {
  orderId: string;
  expectedVersion: number;
}): Promise<ActionResult> {
  const parsed = transitionOrderStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Input tidak valid.",
    };
  }

  const { orderId, expectedVersion } = parsed.data;
  const { staff, admin, ip, device } = await applyOperationalAuditContext(
    ["owner", "waiter", "cashier"],
    `Pelayan menandai pesanan sudah diantar ke meja (SERVED)`
  );

  const { data: currentOrder } = await admin
    .from("orders")
    .select("id, order_no, status, is_open_bill, open_bill_kitchen_status")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!currentOrder) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const isPendingOpenBillReady =
    currentOrder.status === "pending" &&
    Boolean(currentOrder.is_open_bill) &&
    currentOrder.open_bill_kitchen_status === "ready";

  if (currentOrder.status !== "ready" && !isPendingOpenBillReady) {
    return {
      ok: false,
      message: "Order ini sudah ditandai selesai oleh pelayan lain.",
    };
  }

  const servedAtIso = new Date().toISOString();
  const servedUpdatePayload: Record<string, unknown> = {
    served_at: servedAtIso,
    served_by: staff.userId,
  };
  if (isPendingOpenBillReady) {
    servedUpdatePayload.open_bill_kitchen_status = "served";
  } else {
    servedUpdatePayload.status = "served";
  }

  const { data: updated, error: updErr } = await admin
    .from("orders")
    .update(servedUpdatePayload)
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .eq("status", String(currentOrder.status))
    .eq("version", expectedVersion)
    .select("id, order_no, table_id")
    .maybeSingle();

  if (updErr || !updated) {
    return {
      ok: false,
      message:
        updErr?.message ??
        "Order ini sudah ditandai selesai oleh pelayan lain.",
    };
  }

  // Catat pengakhiran otomatis sesi pantau layar pelanggan (jika order reguler) atau pengantaran Open Bill
  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "order.customer_session_expired_on_served",
    entity: "orders",
    entity_id: orderId,
    before: { status: currentOrder.status, session_expired: false },
    after: {
      status: isPendingOpenBillReady ? "pending" : "served",
      open_bill_kitchen_status: isPendingOpenBillReady ? "served" : null,
      served_at: servedAtIso,
      served_by: staff.fullName,
      session_expired: !isPendingOpenBillReady,
    },
    reason: isPendingOpenBillReady
      ? `Pesanan Open Bill #${updated.order_no} telah diantar oleh ${staff.fullName}; bill tetap terbuka menunggu pembayaran.`
      : `Pesanan #${updated.order_no} telah disajikan oleh ${staff.fullName}; sesi pantau pelanggan berakhir otomatis.`,
    prev_hash: "",
    hash: "",
  });

  await broadcastOutletOrderChange({
    outletId: staff.outletId,
    orderId,
    eventType: "order.served",
    status: isPendingOpenBillReady ? "pending" : "served",
  });

  revalidatePath("/antar");
  revalidatePath("/kasir");
  revalidatePath("/dashboard/transaksi");

  return {
    ok: true,
    message: isPendingOpenBillReady
      ? `Order Open Bill #${updated.order_no} sudah diantar ke pelanggan. Bill tetap aktif di Layar Kasir.`
      : `Order #${updated.order_no} selesai disajikan (SERVED). Sesi pantau pelanggan pada meja tersebut otomatis ditutup.`,
  };
}

/**
 * Mengambil detail tiket order KHUSUS Kitchen (/dapur/struk/[orderId])
 * tanpa menyertakan harga, diskon, pajak, total, atau nominal pembayaran (PRD 5.8).
 */
export async function getKitchenTicketPrintDetail(
  rawOrderId: string
): Promise<OrderReceiptDetail | null> {
  const staff = await requireStaffRole(["owner", "kitchen", "cashier"], "dapur");
  const parsedId = z.string().uuid().safeParse(rawOrderId);
  if (!parsedId.success) {
    return null;
  }

  const admin = createSupabaseAdminClient();
  const orderId = parsedId.data;

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("outlet_id", staff.outletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return null;
  }

  const [outletRes, tableRes, itemsRes, cashierRes] = await Promise.all([
    admin
      .from("outlets")
      .select("name, address")
      .eq("id", staff.outletId)
      .maybeSingle(),
    orderRow.table_id
      ? admin
          .from("tables")
          .select("name")
          .eq("id", orderRow.table_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("order_items")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    orderRow.paid_by
      ? admin
          .from("profiles")
          .select("full_name")
          .eq("id", orderRow.paid_by)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const rawItems = (itemsRes.data ?? []) as Array<Record<string, unknown>>;
  const currentBatch = Number(
    (orderRow as Record<string, unknown>).current_kitchen_batch ?? 1
  );
  const { activeItems } = splitKitchenBatchItems(
    rawItems.map((i) => ({
      id: String(i.id),
      productId: String(i.product_id),
      productName: String(i.product_name),
      unitPrice: 0,
      qty: Number(i.qty),
      note: (i.note as string | null) ?? null,
      kitchenBatch: Number(i.kitchen_batch ?? 1),
      lineTotal: 0,
    })),
    currentBatch
  );

  return {
    orderId,
    outletId: String(orderRow.outlet_id ?? staff.outletId),
    orderNo: String(orderRow.order_no),
    outletName: String(outletRes.data?.name ?? "1621 GROUP"),
    outletAddress: (outletRes.data?.address as string | null) ?? null,
    receiptFooter: null,
    wifiName: null,
    wifiPassword: null,
    orderType: (orderRow.order_type as OrderType) ?? "dine_in",
    tableName: formatOrderDestinationLabel({
      orderType: String(orderRow.order_type ?? "dine_in"),
      tableName: tableRes.data?.name ?? null,
      customerName:
        ((orderRow as Record<string, unknown>).customer_name as
          | string
          | null
          | undefined) ?? null,
      fallbackNoTable: "-",
    }),
    status: orderRow.status as OrderStatus,
    isOpenBill: Boolean((orderRow as Record<string, unknown>).is_open_bill),
    currentKitchenBatch: currentBatch,
    cashierName: String(cashierRes.data?.full_name ?? staff.fullName),
    paymentMethod: "cash",
    subtotal: 0,
    discount: 0,
    discountReason: null,
    serviceRate: null,
    serviceAmount: 0,
    taxRate: null,
    taxAmount: 0,
    priceIncludesTax: false,
    total: 0,
    amountReceived: 0,
    changeAmount: 0,
    createdAt: String(orderRow.created_at),
    paidAt: (orderRow.paid_at as string | null) ?? null,
    cancelledAt: (orderRow.cancelled_at as string | null) ?? null,
    cancelReason: (orderRow.cancel_reason as string | null) ?? null,
    isEntertain: Boolean((orderRow as Record<string, unknown>).is_entertain),
    entertainReason:
      ((orderRow as Record<string, unknown>).entertain_reason as
        | string
        | null
        | undefined) ?? null,
    refund: null,
    items: activeItems.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.productName,
      unitPrice: 0,
      qty: i.qty,
      note: i.note,
      lineTotal: 0,
    })),
  };
}

/**
 * Server Action: Mencatat cetak tiket antrean dari Layar Kitchen ke audit_logs.
 */
export async function recordKitchenTicketPrintAction(rawInput: {
  orderId: string;
}): Promise<ActionResult> {
  const parsedId = z.string().uuid().safeParse(rawInput.orderId);
  if (!parsedId.success) {
    return { ok: false, message: "ID order tidak valid." };
  }

  const staff = await requireStaffRole(
    ["owner", "kitchen", "cashier"],
    "dapur"
  );
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "kitchen-browser";
  const admin = createSupabaseAdminClient();

  const { data: orderRow } = await admin
    .from("orders")
    .select("id, outlet_id, order_no")
    .eq("id", parsedId.data)
    .eq("outlet_id", staff.outletId)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Order tidak ditemukan." };
  }

  const reason = `Cetak tiket kitchen Order #${orderRow.order_no} oleh ${staff.fullName}`;
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: reason,
  });

  await admin.from("audit_logs").insert({
    outlet_id: staff.outletId,
    user_id: staff.userId,
    role: staff.role,
    device,
    ip,
    action: "kitchen_ticket.printed",
    entity: "orders",
    entity_id: orderRow.id,
    before: null,
    after: {
      order_no: orderRow.order_no,
      printed_by: staff.fullName,
    },
    reason,
    prev_hash: "",
    hash: "",
  });

  return {
    ok: true,
    message: `Cetak tiket kitchen Order #${orderRow.order_no} dicatat di Jejak Audit.`,
  };
}

