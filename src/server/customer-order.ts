"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import type { ProductAddonGroupWithOptions } from "@/lib/addons";
import {
  isOutletQrisDisabled,
  resolveCustomerPaymentChoice,
} from "@/lib/customer-order";
import { getTodayPrefixWIB } from "@/lib/datetime";
import { calculateOrderTotals, type TaxAndServiceConfig } from "@/lib/money";
import {
  mapOutletRowToView,
  type LandingBannerItem,
} from "@/lib/outlets";
import { generateQrSvgString } from "@/lib/qrcode";
import { generateDynamicQrisPayload } from "@/lib/qris";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  CategoryRow,
  OrderItemRow,
  OrderStatus,
  PaymentMethod,
  ProductRow,
} from "@/lib/types/database";
import {
  insertOrderItemsWithAddonFallback,
  loadOutletAddonCatalog,
  resolveServerOrderItemsWithAddons,
} from "@/server/addon-helpers";
import {
  getCachedCustomerOutletRow,
  getCachedOutletMenuCatalog,
} from "@/server/outlet-catalog-cache";
import { isUniqueOrderNoViolation } from "@/server/query-helpers";
import { broadcastOutletOrderChange } from "@/server/realtime-broadcast";

const DEFAULT_FALLBACK_STATIC_QRIS =
  "00020101021126650014ID.CO.QRIS.WWW01189360050300000898240214123456789012340303UMI5204581253033605802ID59101621 GROUP6007JAKARTA6105101106304A1B2";

const MAX_PENDING_ORDERS_PER_TABLE = 3;
const MAX_DISTINCT_ITEMS_PER_ORDER = 25;
const MAX_QTY_PER_ITEM = 50;

const qrTokenSchema = z
  .string()
  .trim()
  .min(16, "Token QR meja tidak valid.")
  .max(128, "Token QR meja tidak valid.");

const createCustomerOrderSchema = z.object({
  qrToken: qrTokenSchema,
  paymentChoice: z.enum(["qris", "cash"]),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Idempotency key tidak valid.")
    .max(120, "Idempotency key terlalu panjang."),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("ID produk tidak valid."),
        qty: z
          .number()
          .int("Jumlah item harus bilangan bulat.")
          .min(1, "Jumlah minimal 1.")
          .max(
            MAX_QTY_PER_ITEM,
            `Maksimal ${MAX_QTY_PER_ITEM} porsi per item.`
          ),
        note: z
          .string()
          .trim()
          .max(160, "Catatan item maksimal 160 karakter.")
          .nullable()
          .optional(),
        addonOptionIds: z
          .array(z.string().uuid("ID opsi add-on tidak valid."))
          .max(40)
          .optional(),
      })
    )
    .min(1, "Keranjang pesanan tidak boleh kosong.")
    .max(
      MAX_DISTINCT_ITEMS_PER_ORDER,
      `Maksimal ${MAX_DISTINCT_ITEMS_PER_ORDER} jenis menu per pesanan.`
    ),
});

export interface CustomerTablePublicData {
  table: {
    id: string;
    tableNo: number;
    name: string;
    qrToken: string;
  };
  outlet: {
    id: string;
    name: string;
    address: string | null;
    description: string | null;
    logoUrl: string;
    themeColor: string;
    isShiftOpen: boolean;
    orderExpiryMinutes: number;
    taxConfig: TaxAndServiceConfig;
    qrisMerchantName: string;
    isQrisUnderMaintenance: boolean;
    landingBanners: LandingBannerItem[];
    landingNewsTitle: string;
    landingNewsBannerUrl: string | null;
    operatingHours: string;
    landingTagline: string | null;
    partnershipUrl: string | null;
    reservationUrl: string | null;
    feedbackUrl: string | null;
  };
  categories: CategoryRow[];
  products: ProductRow[];
  addonsByProduct: Record<string, ProductAddonGroupWithOptions[]>;
}

export interface CustomerOrderTrackingView {
  orderId: string;
  orderNo: string;
  tableNo: number;
  tableName: string;
  outletName: string;
  qrisMerchantName: string;
  paymentChoice: PaymentMethod;
  status: OrderStatus;
  isOpenBill: boolean;
  subtotal: number;
  discount: number;
  serviceRate: number | null;
  serviceAmount: number;
  taxRate: number | null;
  taxAmount: number;
  priceIncludesTax: boolean;
  total: number;
  expiresAt: string | null;
  createdAt: string;
  paidAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  customerClaimedPaidAt: string | null;
  sessionExpired: boolean;
  qrisSvg: string | null;
  items: Array<
    Pick<
      OrderItemRow,
      "id" | "product_name" | "unit_price" | "qty" | "note" | "line_total"
    >
  >;
}

export interface CreateCustomerOrderResult {
  ok: boolean;
  message: string;
  order?: CustomerOrderTrackingView;
}

async function getCustomerRequestMeta(): Promise<{ ip: string; device: string }> {
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "customer-browser";
  return { ip, device };
}

/**
 * Mengambil data meja, konfigurasi outlet, kategori, dan produk aktif
 * berdasarkan qr_token. Halaman pelanggan TIDAK pernah mengakses tabel langsung.
 */
export async function getCustomerTableMenuByToken(
  rawToken: string
): Promise<CustomerTablePublicData | null> {
  const parsedToken = qrTokenSchema.safeParse(rawToken);
  if (!parsedToken.success) {
    return null;
  }

  const admin = createSupabaseAdminClient();
  const { data: tableRow, error: tableErr } = await admin
    .from("tables")
    .select("id, outlet_id, table_no, name, qr_token, is_active, deleted_at")
    .eq("qr_token", parsedToken.data)
    .eq("is_active", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (tableErr || !tableRow) {
    return null;
  }

  const outletId = String(tableRow.outlet_id);
  const [rawOutlet, menuCatalog] = await Promise.all([
    getCachedCustomerOutletRow(outletId),
    getCachedOutletMenuCatalog(outletId),
  ]);

  if (!rawOutlet) {
    return null;
  }

  const outletView = mapOutletRowToView(rawOutlet);

  return {
    table: {
      id: String(tableRow.id),
      tableNo: Number(tableRow.table_no),
      name: String(tableRow.name),
      qrToken: String(tableRow.qr_token),
    },
    outlet: {
      id: String(rawOutlet.id),
      name: outletView.name,
      address: outletView.address,
      description: outletView.description,
      logoUrl: outletView.logoUrl,
      themeColor: outletView.themeColor,
      isShiftOpen:
        rawOutlet.is_shift_open === undefined ||
        rawOutlet.is_shift_open === null
          ? true
          : Boolean(rawOutlet.is_shift_open),
      orderExpiryMinutes: Number(rawOutlet.order_expiry_minutes ?? 15),
      taxConfig: {
        taxEnabled: Boolean(rawOutlet.tax_enabled),
        taxPercent:
          rawOutlet.tax_percent !== null && rawOutlet.tax_percent !== undefined
            ? Number(rawOutlet.tax_percent)
            : null,
        serviceEnabled: Boolean(rawOutlet.service_enabled),
        servicePercent:
          rawOutlet.service_percent !== null &&
          rawOutlet.service_percent !== undefined
            ? Number(rawOutlet.service_percent)
            : null,
        priceIncludesTax: Boolean(rawOutlet.price_includes_tax),
      },
      qrisMerchantName: String(
        (rawOutlet.qris_merchant_name as string | null) ??
          rawOutlet.name ??
          "1621 GROUP"
      ),
      isQrisUnderMaintenance: isOutletQrisDisabled(rawOutlet),
      landingBanners: outletView.landingBanners,
      landingNewsTitle: outletView.landingNewsTitle,
      landingNewsBannerUrl: outletView.landingNewsBannerUrl,
      operatingHours: outletView.operatingHours,
      landingTagline: outletView.landingTagline,
      partnershipUrl: outletView.partnershipUrl,
      reservationUrl: outletView.reservationUrl,
      feedbackUrl: outletView.feedbackUrl,
    },
    categories: menuCatalog.categories,
    products: menuCatalog.products,
    addonsByProduct: menuCatalog.addonsByProduct,
  };
}

/**
 * Helper pembuat nomor order berurutan per outlet per hari (contoh: 20261107-0001).
 */
async function generateNextOrderNo(
  outletId: string,
  seqOffset = 0
): Promise<string> {
  const admin = createSupabaseAdminClient();
  const prefix = getTodayPrefixWIB(new Date());

  const { data: latestOrders } = await admin
    .from("orders")
    .select("order_no")
    .eq("outlet_id", outletId)
    .like("order_no", `${prefix}-%`)
    .order("order_no", { ascending: false })
    .limit(1);

  const latestOrderNo = latestOrders?.[0]?.order_no;
  let nextSeq = 1;

  if (latestOrderNo) {
    const parts = latestOrderNo.split("-");
    const lastNumber = Number.parseInt(parts[1] ?? "0", 10);
    if (Number.isFinite(lastNumber) && lastNumber >= 1) {
      nextSeq = lastNumber + 1;
    }
  }

  return `${prefix}-${String(nextSeq + seqOffset).padStart(4, "0")}`;
}

/**
 * Membangun objek CustomerOrderTrackingView untuk dikembalikan ke layar pelanggan.
 */
async function buildCustomerOrderTrackingView(params: {
  orderRecord: Record<string, unknown>;
  tableNo: number;
  tableName: string;
  outletRecord: Record<string, unknown>;
}): Promise<CustomerOrderTrackingView> {
  const admin = createSupabaseAdminClient();
  const orderId = String(params.orderRecord.id);

  const [{ data: itemsData }, { data: claimAuditData }] = await Promise.all([
    admin
      .from("order_items")
      .select("id, product_name, unit_price, qty, note, line_total")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    admin
      .from("audit_logs")
      .select("action, after, created_at")
      .eq("entity", "orders")
      .eq("entity_id", orderId)
      .in("action", [
        "order.customer_claimed_qris_paid",
        "order.payment_choice_selected",
        "order.tracking_session_expired",
      ])
      .order("id", { ascending: false }),
  ]);

  const auditList = (claimAuditData ?? []) as Array<{
    action: string;
    after: Record<string, unknown> | null;
    created_at: string;
  }>;

  const claimEvent = auditList.find(
    (a) => a.action === "order.customer_claimed_qris_paid"
  );
  const choiceEvent = auditList.find(
    (a) => a.action === "order.payment_choice_selected"
  );
  const expiredEvent = auditList.find(
    (a) => a.action === "order.tracking_session_expired"
  );

  const rawPaymentChoice =
    (params.orderRecord.payment_choice as PaymentMethod | undefined) ??
    (choiceEvent?.after?.payment_choice as PaymentMethod | undefined) ??
    "qris";

  const customerClaimedPaidAt =
    (params.orderRecord.customer_claimed_paid_at as string | null) ??
    claimEvent?.created_at ??
    null;

  const status = params.orderRecord.status as OrderStatus;
  const total = Number(params.orderRecord.total ?? 0);
  const orderNo = String(params.orderRecord.order_no ?? "");

  // Hasilkan SVG QRIS bernominal murni + label MEJA-<no> atau gambar QRIS upload jika metode bayar QRIS dan status masih pending
  let qrisSvg: string | null = null;
  if (rawPaymentChoice === "qris" && status === "pending" && total > 0) {
    const rawStaticPayload =
      (params.outletRecord.qris_raw_payload as string | null)?.trim() ??
      DEFAULT_FALLBACK_STATIC_QRIS;
    if (rawStaticPayload.startsWith("data:image/")) {
      // Gambar QRIS utuh milik toko (Base64)
      qrisSvg = rawStaticPayload;
    } else {
      // Prioritaskan SVG dari payload statis toko langsung agar kompatibel 100% saat pelanggan scan
      try {
        qrisSvg = generateQrSvgString(rawStaticPayload, 2);
      } catch {
        try {
          const dynamicPayload = generateDynamicQrisPayload({
            staticQrisPayload: rawStaticPayload,
            amountRupiah: total,
            tableNo: params.tableNo,
            orderNo,
          });
          qrisSvg = generateQrSvgString(dynamicPayload, 2);
        } catch {
          qrisSvg = generateQrSvgString(DEFAULT_FALLBACK_STATIC_QRIS, 2);
        }
      }
    }
  }

  const trackingExpiredColumn = params.orderRecord.tracking_expired_at as
    | string
    | null
    | undefined;
  const sessionExpired = Boolean(trackingExpiredColumn || expiredEvent);

  return {
    orderId,
    orderNo,
    tableNo: params.tableNo,
    tableName: params.tableName,
    outletName: String(params.outletRecord.name ?? "Outlet"),
    qrisMerchantName: String(
      (params.outletRecord.qris_merchant_name as string | null) ??
        params.outletRecord.name ??
        "1621 GROUP"
    ),
    paymentChoice: rawPaymentChoice,
    status,
    isOpenBill: Boolean(params.orderRecord.is_open_bill),
    subtotal: Number(params.orderRecord.subtotal ?? 0),
    discount: Number(params.orderRecord.discount ?? 0),
    serviceRate:
      params.orderRecord.service_rate !== null &&
      params.orderRecord.service_rate !== undefined
        ? Number(params.orderRecord.service_rate)
        : null,
    serviceAmount: Number(params.orderRecord.service_amount ?? 0),
    taxRate:
      params.orderRecord.tax_rate !== null &&
      params.orderRecord.tax_rate !== undefined
        ? Number(params.orderRecord.tax_rate)
        : null,
    taxAmount: Number(params.orderRecord.tax_amount ?? 0),
    priceIncludesTax: Boolean(params.orderRecord.price_includes_tax),
    total,
    expiresAt: (params.orderRecord.expires_at as string | null) ?? null,
    createdAt: String(params.orderRecord.created_at),
    paidAt: (params.orderRecord.paid_at as string | null) ?? null,
    readyAt: (params.orderRecord.ready_at as string | null) ?? null,
    servedAt: (params.orderRecord.served_at as string | null) ?? null,
    cancelledAt: (params.orderRecord.cancelled_at as string | null) ?? null,
    cancelReason: (params.orderRecord.cancel_reason as string | null) ?? null,
    customerClaimedPaidAt,
    sessionExpired,
    qrisSvg,
    items: ((itemsData ?? []) as Array<
      Pick<
        OrderItemRow,
        "id" | "product_name" | "unit_price" | "qty" | "note" | "line_total"
      >
    >).map((item) => ({
      id: item.id,
      product_name: item.product_name,
      unit_price: Number(item.unit_price),
      qty: Number(item.qty),
      note: item.note ?? null,
      line_total: Number(item.line_total),
    })),
  };
}

/**
 * Server Action: Pelanggan mengirim pesanan baru dari halaman QR meja (/m/[token]).
 * - Nomor meja ditentukan server dari qr_token.
 * - Harga dan nama produk diambil dari database (snapshot ke order_items).
 * - Total, service, dan pajak dihitung di server lewat src/lib/money.ts.
 * - Rate limit order PENDING per meja dan idempotency_key untuk mencegah duplikat.
 */
export async function createCustomerOrderAction(rawInput: {
  qrToken: string;
  paymentChoice: PaymentMethod;
  idempotencyKey: string;
  items: Array<{
    productId: string;
    qty: number;
    note?: string | null;
    addonOptionIds?: string[];
  }>;
}): Promise<CreateCustomerOrderResult> {
  const parsed = createCustomerOrderSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Data pesanan tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { qrToken, paymentChoice, idempotencyKey, items } = parsed.data;

  // 1. Validasi Meja dari qr_token
  const { data: tableRow, error: tableErr } = await admin
    .from("tables")
    .select("id, outlet_id, table_no, name, is_active, deleted_at")
    .eq("qr_token", qrToken)
    .eq("is_active", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (tableErr || !tableRow) {
    return {
      ok: false,
      message:
        "QR meja tidak berlaku atau sudah diganti. Silakan pindai ulang QR di meja Anda.",
    };
  }

  // 2. Ambil konfigurasi Outlet
  const { data: outletRow, error: outletErr } = await admin
    .from("outlets")
    .select("*")
    .eq("id", tableRow.outlet_id)
    .is("deleted_at", null)
    .single();

  if (outletErr || !outletRow) {
    return { ok: false, message: "Konfigurasi outlet tidak ditemukan." };
  }

  const rawOutlet = outletRow as Record<string, unknown>;
  if (rawOutlet.is_shift_open === false) {
    return {
      ok: false,
      message:
        "Mohon maaf, kedai / shift kasir sedang ditutup. Pesanan akan dibuka kembali setelah kasir memulai shift baru.",
    };
  }
  const paymentValidation = resolveCustomerPaymentChoice(
    paymentChoice,
    isOutletQrisDisabled(rawOutlet)
  );
  if (!paymentValidation.ok) {
    return {
      ok: false,
      message: paymentValidation.message,
    };
  }

  // 3. Cek Idempotency Key (Anti-duplikat saat sinyal pelanggan jelek)
  const { data: existingOrder } = await admin
    .from("orders")
    .select("*")
    .eq("idempotency_key", idempotencyKey)
    .eq("table_id", tableRow.id)
    .maybeSingle();

  if (existingOrder) {
    const view = await buildCustomerOrderTrackingView({
      orderRecord: existingOrder as Record<string, unknown>,
      tableNo: Number(tableRow.table_no),
      tableName: String(tableRow.name),
      outletRecord: rawOutlet,
    });
    return {
      ok: true,
      message: "Pesanan Anda telah diterima.",
      order: view,
    };
  }

  // 4. Kedaluwarsakan order PENDING lama di meja ini yang sudah lewat batas waktu,
  //    lalu cek rate limit jumlah order PENDING aktif di meja ini.
  const nowIso = new Date().toISOString();
  await admin
    .from("orders")
    .update({ status: "expired" })
    .eq("table_id", tableRow.id)
    .eq("status", "pending")
    .lt("expires_at", nowIso);

  const { count: activePendingCount } = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("table_id", tableRow.id)
    .eq("status", "pending")
    .is("deleted_at", null);

  if ((activePendingCount ?? 0) >= MAX_PENDING_ORDERS_PER_TABLE) {
    return {
      ok: false,
      message: `Meja ini sudah memiliki ${activePendingCount} pesanan yang menunggu pembayaran. Silakan selesaikan pembayaran terlebih dahulu.`,
    };
  }

  // 5. Ambil produk dan katalog add-on dari database untuk validasi & snapshot harga sah
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const [{ data: dbProducts, error: prodErr }, addonCatalog] = await Promise.all([
    admin
      .from("products")
      .select("id, name, price, is_available, is_active, deleted_at")
      .eq("outlet_id", tableRow.outlet_id)
      .in("id", productIds),
    loadOutletAddonCatalog(String(tableRow.outlet_id)),
  ]);

  if (prodErr || !dbProducts) {
    return { ok: false, message: "Gagal memuat daftar harga produk." };
  }

  const productMap = new Map<
    string,
    { name: string; price: number; isAvailable: boolean }
  >();
  for (const p of dbProducts) {
    if (p.is_active && p.deleted_at === null) {
      productMap.set(String(p.id), {
        name: String(p.name),
        price: Number(p.price),
        isAvailable: Boolean(p.is_available),
      });
    }
  }

  const resolvedOrderItems = resolveServerOrderItemsWithAddons({
    items,
    productMap,
    addonsByProduct: addonCatalog.addonsByProduct,
  });

  if (!resolvedOrderItems.ok) {
    return {
      ok: false,
      message: resolvedOrderItems.message,
    };
  }

  const normalizedItems = resolvedOrderItems.items;

  // 6. Hitung total, pajak, dan service charge di server menggunakan src/lib/money.ts
  const taxConfig: TaxAndServiceConfig = {
    taxEnabled: Boolean(rawOutlet.tax_enabled),
    taxPercent:
      rawOutlet.tax_percent !== null && rawOutlet.tax_percent !== undefined
        ? Number(rawOutlet.tax_percent)
        : null,
    serviceEnabled: Boolean(rawOutlet.service_enabled),
    servicePercent:
      rawOutlet.service_percent !== null &&
      rawOutlet.service_percent !== undefined
        ? Number(rawOutlet.service_percent)
        : null,
    priceIncludesTax: Boolean(rawOutlet.price_includes_tax),
  };

  const totals = calculateOrderTotals({
    items: normalizedItems.map((i) => ({
      unitPrice: i.unitPrice,
      qty: i.qty,
    })),
    config: taxConfig,
  });

  // 7. Siapkan nomor order & waktu kedaluwarsa (default 15 menit)
  const expiryMinutes = Number(rawOutlet.order_expiry_minutes ?? 15);
  const expiresAt = new Date(
    Date.now() + expiryMinutes * 60 * 1000
  ).toISOString();

  const { ip, device } = await getCustomerRequestMeta();
  await admin.rpc("set_audit_context", {
    p_user_id: null,
    p_role: "customer_qr",
    p_device: `${device} | table=${tableRow.name} | token=${qrToken.slice(0, 12)}`,
    p_ip: ip,
    p_reason: `Pesanan mandiri pelanggan dari ${tableRow.name} (${paymentChoice.toUpperCase()})`,
  });

  // 8. Simpan ke tabel orders (dengan retry otomatis jika nomor order bentrok saat traffic padat)
  let insertedOrder: Record<string, unknown> | null = null;
  let orderNo = "";
  let lastOrderInsertError: string | null = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    orderNo = await generateNextOrderNo(String(tableRow.outlet_id), attempt);
    const baseOrderPayload = {
      outlet_id: tableRow.outlet_id,
      order_no: orderNo,
      source: "customer_qr" as const,
      order_type: "dine_in" as const,
      table_id: tableRow.id,
      status: "pending" as const,
      subtotal: totals.subtotal,
      discount: 0,
      discount_reason: null,
      service_rate: totals.serviceRate,
      service_amount: totals.serviceAmount,
      tax_rate: totals.taxRate,
      tax_amount: totals.taxAmount,
      price_includes_tax: totals.priceIncludesTax,
      total: totals.total,
      idempotency_key: idempotencyKey,
      expires_at: expiresAt,
    };

    const { data: tryWithPaymentChoice, error: errWithChoice } = await admin
      .from("orders")
      .insert({
        ...baseOrderPayload,
        payment_choice: paymentChoice,
      })
      .select("*")
      .single();

    if (!errWithChoice && tryWithPaymentChoice) {
      insertedOrder = tryWithPaymentChoice as Record<string, unknown>;
      break;
    }

    if (isUniqueOrderNoViolation(errWithChoice)) {
      lastOrderInsertError = errWithChoice?.message ?? null;
      continue;
    }

    const { data: fallbackOrder, error: fallbackErr } = await admin
      .from("orders")
      .insert(baseOrderPayload)
      .select("*")
      .single();

    if (!fallbackErr && fallbackOrder) {
      insertedOrder = fallbackOrder as Record<string, unknown>;
      break;
    }

    if (isUniqueOrderNoViolation(fallbackErr)) {
      lastOrderInsertError = fallbackErr?.message ?? null;
      continue;
    }

    lastOrderInsertError =
      fallbackErr?.message ?? errWithChoice?.message ?? "Unknown error";
    break;
  }

  if (!insertedOrder) {
    return {
      ok: false,
      message: `Gagal membuat pesanan: ${lastOrderInsertError ?? "Unknown error"}`,
    };
  }

  const orderId = String(insertedOrder.id);

  // Catat pilihan metode bayar & nomor meja di audit_logs
  await admin.from("audit_logs").insert({
    outlet_id: String(tableRow.outlet_id),
    user_id: null,
    role: "customer_qr",
    device,
    ip,
    action: "order.payment_choice_selected",
    entity: "orders",
    entity_id: orderId,
    before: null,
    after: {
      order_no: orderNo,
      table_no: Number(tableRow.table_no),
      table_name: String(tableRow.name),
      payment_choice: paymentChoice,
      total: totals.total,
    },
    reason: `Pelanggan memilih metode pembayaran ${paymentChoice.toUpperCase()} di ${tableRow.name}`,
    prev_hash: "",
    hash: "",
  });

  // 9. Simpan snapshot item + add-on ke order_items
  const { error: itemsErr } = await insertOrderItemsWithAddonFallback(
    orderId,
    normalizedItems
  );

  if (itemsErr) {
    return {
      ok: false,
      message: `Gagal menyimpan daftar menu pesanan: ${itemsErr.message}`,
    };
  }

  // Kirim broadcast instan SETELAH order_items selesai tersimpan agar Kasir menerima item lengkap
  await broadcastOutletOrderChange({
    outletId: String(tableRow.outlet_id),
    orderId,
    eventType: "order.created",
    source: "customer_qr",
    status: "pending",
  });
  revalidatePath("/kasir");

  const view = await buildCustomerOrderTrackingView({
    orderRecord: insertedOrder,
    tableNo: Number(tableRow.table_no),
    tableName: String(tableRow.name),
    outletRecord: rawOutlet,
  });

  return {
    ok: true,
    message: "Pesanan berhasil dikirim!",
    order: view,
  };
}

/**
 * Server Action: Pelanggan menekan tombol "Saya Sudah Bayar" setelah membayar QRIS di meja.
 * Mencatat sinyal konfirmasi berisi Nomor Meja + Nominal Tagihan agar langsung muncul
 * di Layar Kasir untuk diverifikasi kasir ("Pembayaran Sesuai").
 */
export async function confirmCustomerQrisPaidAction(rawInput: {
  qrToken: string;
  orderId: string;
}): Promise<CreateCustomerOrderResult> {
  const schema = z.object({
    qrToken: qrTokenSchema,
    orderId: z.string().uuid("ID pesanan tidak valid."),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, message: "Permintaan konfirmasi tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const { qrToken, orderId } = parsed.data;

  const { data: tableRow } = await admin
    .from("tables")
    .select("id, outlet_id, table_no, name")
    .eq("qr_token", qrToken)
    .eq("is_active", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (!tableRow) {
    return { ok: false, message: "Token QR meja tidak valid." };
  }

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("table_id", tableRow.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Pesanan tidak ditemukan untuk meja ini." };
  }

  const rawOrder = orderRow as Record<string, unknown>;
  if (rawOrder.status !== "pending") {
    return {
      ok: false,
      message: `Status pesanan saat ini sudah ${String(rawOrder.status).toUpperCase()}.`,
    };
  }

  const claimedAtIso = new Date().toISOString();
  const { ip, device } = await getCustomerRequestMeta();

  // Coba update kolom customer_claimed_paid_at jika migrasi 0004 sudah dijalankan
  const { data: updatedOrder } = await admin
    .from("orders")
    .update({ customer_claimed_paid_at: claimedAtIso })
    .eq("id", orderId)
    .select("*")
    .maybeSingle();

  // Selalu catat event order.customer_claimed_qris_paid ke audit_logs dengan Nomor Meja + Nominal
  await admin.from("audit_logs").insert({
    outlet_id: String(tableRow.outlet_id),
    user_id: null,
    role: "customer_qr",
    device,
    ip,
    action: "order.customer_claimed_qris_paid",
    entity: "orders",
    entity_id: orderId,
    before: { customer_claimed_paid_at: null },
    after: {
      customer_claimed_paid_at: claimedAtIso,
      order_no: String(rawOrder.order_no),
      table_no: Number(tableRow.table_no),
      table_name: String(tableRow.name),
      total: Number(rawOrder.total),
    },
    reason: `Pelanggan di ${tableRow.name} menekan 'Saya Sudah Bayar' untuk QRIS sebesar Rp ${Number(rawOrder.total).toLocaleString("id-ID")}`,
    prev_hash: "",
    hash: "",
  });

  await broadcastOutletOrderChange({
    outletId: String(tableRow.outlet_id),
    orderId,
    eventType: "order.qris_claimed",
    source: "customer_qr",
    status: "pending",
  });
  revalidatePath("/kasir");

  const outletRow = await getCachedCustomerOutletRow(String(tableRow.outlet_id));

  const view = await buildCustomerOrderTrackingView({
    orderRecord: (updatedOrder ?? rawOrder) as Record<string, unknown>,
    tableNo: Number(tableRow.table_no),
    tableName: String(tableRow.name),
    outletRecord: outletRow ?? {},
  });

  return {
    ok: true,
    message:
      "Konfirmasi pembayaran dikirim ke Kasir. Mohon tunggu Kasir memverifikasi pembayaran Anda.",
    order: view,
  };
}

/**
 * Server Action: Memantau status terkini pesanan milik meja tersebut.
 * - Otomatis mengubah PENDING -> EXPIRED jika melewati expires_at.
 * - Jika acknowledgeServed = true pada order berstatus SERVED, mengunci sesi tracking
 *   sehingga halaman order lama tersebut resmi berakhir (expired) dan tidak dapat diakses lagi.
 */
export async function getCustomerOrderStatusAction(rawInput: {
  qrToken: string;
  orderId: string;
  acknowledgeServed?: boolean;
}): Promise<CreateCustomerOrderResult> {
  const schema = z.object({
    qrToken: qrTokenSchema,
    orderId: z.string().uuid(),
    acknowledgeServed: z.boolean().optional(),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, message: "Parameter pemantauan tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const { qrToken, orderId, acknowledgeServed } = parsed.data;

  const { data: tableRow } = await admin
    .from("tables")
    .select("id, outlet_id, table_no, name")
    .eq("qr_token", qrToken)
    .eq("is_active", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (!tableRow) {
    return { ok: false, message: "Token QR meja tidak valid." };
  }

  const { data: orderRow } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("table_id", tableRow.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow) {
    return { ok: false, message: "Pesanan tidak ditemukan." };
  }

  let currentOrder = orderRow as Record<string, unknown>;

  // Cek kedaluwarsa otomatis 15 menit di sisi server (dikecualikan untuk Open Bill)
  if (
    currentOrder.status === "pending" &&
    !Boolean(currentOrder.is_open_bill) &&
    currentOrder.expires_at &&
    new Date(String(currentOrder.expires_at)).getTime() <= Date.now()
  ) {
    const { data: expiredRow } = await admin
      .from("orders")
      .update({ status: "expired" })
      .eq("id", orderId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (expiredRow) {
      currentOrder = expiredRow as Record<string, unknown>;
    }
  }

  // Jika order sudah SERVED dan pelanggan/layar mengonfirmasi akhir sesi tracking
  if (acknowledgeServed && currentOrder.status === "served") {
    const { ip, device } = await getCustomerRequestMeta();
    await admin
      .from("orders")
      .update({ tracking_expired_at: new Date().toISOString() })
      .eq("id", orderId);

    await admin.from("audit_logs").insert({
      outlet_id: String(tableRow.outlet_id),
      user_id: null,
      role: "customer_qr",
      device,
      ip,
      action: "order.tracking_session_expired",
      entity: "orders",
      entity_id: orderId,
      before: null,
      after: {
        order_no: String(currentOrder.order_no),
        status: "served",
        tracking_expired: true,
      },
      reason: "Sesi pemantauan order pelanggan berakhir otomatis setelah SERVED",
      prev_hash: "",
      hash: "",
    });
  }

  const outletRow = await getCachedCustomerOutletRow(String(tableRow.outlet_id));

  const view = await buildCustomerOrderTrackingView({
    orderRecord: currentOrder,
    tableNo: Number(tableRow.table_no),
    tableName: String(tableRow.name),
    outletRecord: outletRow ?? {},
  });

  return {
    ok: true,
    message: "Status pesanan diperbarui.",
    order: view,
  };
}
