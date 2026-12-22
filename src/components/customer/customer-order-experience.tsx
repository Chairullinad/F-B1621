"use client";

import * as React from "react";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coffee,
  CupSoda,
  MapPin,
  Search,
  ShoppingBag,
  Soup,
  Utensils,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatDateTimeWIB } from "@/lib/datetime";
import { playToneSequence } from "@/lib/audio";
import { calculateOrderTotals, formatRupiah } from "@/lib/money";
import type {
  OrderItemAddonSnapshot,
  PaymentMethod,
  ProductRow,
} from "@/lib/types/database";
import {
  confirmCustomerQrisPaidAction,
  createCustomerOrderAction,
  getCustomerOrderStatusAction,
  type CustomerOrderTrackingView,
  type CustomerTablePublicData,
} from "@/server/customer-order";
import { ProductAddonPickerModal } from "../shared/product-addon-picker-modal";
import {
  CustomerCheckoutDetail,
  type CustomerCartItem,
} from "./customer-checkout-detail";
import { CustomerLandingPage } from "./customer-landing-page";
import { CustomerMenuItemCard } from "./customer-menu-item-card";

function generateClientIdempotencyKey(tableNo: number): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `tbl${tableNo}-${Date.now()}-${rand}`;
}

function formatRemainingCountdown(expiresAtIso: string | null, nowMs: number): {
  expired: boolean;
  formatted: string;
} {
  if (!expiresAtIso) {
    return { expired: false, formatted: "--:--" };
  }
  const diffSec = Math.max(
    0,
    Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000)
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    expired: diffSec <= 0,
    formatted: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
  };
}

function playCustomerStatusChime(isAlert = false) {
  playToneSequence(
    [
      { freq: isAlert ? 360 : 587.33, delaySec: 0, durationSec: 0.2 },
      { freq: isAlert ? 260 : 880, delaySec: 0.14, durationSec: 0.38 },
    ],
    {
      type: isAlert ? "sawtooth" : "sine",
      gain: 0.22,
      vibratePattern: isAlert ? [200, 100, 200] : [120, 60, 140],
    }
  );
}

function areTrackingOrdersEqual(
  a: CustomerOrderTrackingView,
  b: CustomerOrderTrackingView
): boolean {
  if (
    a.orderId !== b.orderId ||
    a.status !== b.status ||
    a.isOpenBill !== b.isOpenBill ||
    a.sessionExpired !== b.sessionExpired ||
    a.paymentChoice !== b.paymentChoice ||
    a.customerClaimedPaidAt !== b.customerClaimedPaidAt ||
    a.expiresAt !== b.expiresAt ||
    a.cancelledAt !== b.cancelledAt ||
    a.cancelReason !== b.cancelReason ||
    a.qrisSvg !== b.qrisSvg ||
    a.subtotal !== b.subtotal ||
    a.discount !== b.discount ||
    a.serviceAmount !== b.serviceAmount ||
    a.taxAmount !== b.taxAmount ||
    a.total !== b.total ||
    a.paidAt !== b.paidAt ||
    a.readyAt !== b.readyAt ||
    a.servedAt !== b.servedAt ||
    a.items.length !== b.items.length
  ) {
    return false;
  }

  for (let i = 0; i < a.items.length; i++) {
    const ia = a.items[i];
    const ib = b.items[i];
    if (
      !ia ||
      !ib ||
      ia.id !== ib.id ||
      ia.product_name !== ib.product_name ||
      ia.qty !== ib.qty ||
      ia.unit_price !== ib.unit_price ||
      ia.line_total !== ib.line_total ||
      ia.note !== ib.note
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Komponen timer terisolasi agar detak 1 detik hanya me-render teks angka
 * countdown dan tidak me-render ulang seluruh halaman pemesanan pelanggan.
 */
function OrderCountdownText({ expiresAtIso }: { expiresAtIso: string | null }) {
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  React.useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        syncNow();
      }
    }, 1000);
    const onVisibility = () => {
      if (!document.hidden) syncNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [expiresAtIso]);

  return <>{formatRemainingCountdown(expiresAtIso, nowMs).formatted}</>;
}

export function CustomerOrderExperience({
  data,
}: {
  data: CustomerTablePublicData;
}) {
  const storageKey = `pos1621_active_order_${data.table.qrToken}`;

  const [viewStep, setViewStep] = React.useState<"landing" | "menu" | "detail">(
    "landing"
  );
  const [menuSheetOpen, setMenuSheetOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [pickerProduct, setPickerProduct] = React.useState<ProductRow | null>(
    null
  );
  const [selectedCategoryId, setSelectedCategoryId] =
    React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [cart, setCart] = React.useState<CustomerCartItem[]>([]);
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() =>
    generateClientIdempotencyKey(data.table.tableNo)
  );

  const [activeOrder, setActiveOrder] =
    React.useState<CustomerOrderTrackingView | null>(null);
  const prevStatusRef = React.useRef<string | null>(null);
  const [servedExpireCountdown, setServedExpireCountdown] = React.useState<
    number | null
  >(null);
  const [isPending, startTransition] = React.useTransition();

  const activeOrderId = activeOrder?.orderId ?? null;
  const activeOrderStatus = activeOrder?.status ?? null;
  const activeOrderSessionExpired = activeOrder?.sessionExpired ?? false;
  const activeOrderTableName = activeOrder?.tableName ?? data.table.name;
  const activeOrderCancelReason = activeOrder?.cancelReason ?? null;

  // Muat order aktif dari sessionStorage jika pelanggan me-refresh halaman
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const savedOrderId = window.sessionStorage.getItem(storageKey);
    if (!savedOrderId) return;

    void (async () => {
      const res = await getCustomerOrderStatusAction({
        qrToken: data.table.qrToken,
        orderId: savedOrderId,
      });
      if (res.ok && res.order) {
        setActiveOrder(res.order);
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    })();
  }, [data.table.qrToken, storageKey]);

  // Kembalikan ke menu jika keranjang dikosongkan dari halaman Detail Pesanan
  React.useEffect(() => {
    if (viewStep === "detail" && cart.length === 0) {
      setViewStep("menu");
    }
  }, [cart.length, viewStep]);

  // Deteksi perubahan status pesanan di layar pelanggan untuk notifikasi audio & getar
  React.useEffect(() => {
    if (!activeOrderStatus) {
      prevStatusRef.current = null;
      return;
    }
    const prev = prevStatusRef.current;
    const curr = activeOrderStatus;
    if (prev && prev !== curr) {
      if (curr === "paid") {
        playCustomerStatusChime(false);
        toast.success(
          "Pembayaran Anda telah diverifikasi Kasir! Pesanan sedang dimasak di Kitchen."
        );
      } else if (curr === "served") {
        playCustomerStatusChime(false);
        toast.success("Pesanan Anda telah selesai disajikan. Selamat menikmati!");
      } else if (curr === "cancelled" || curr === "expired") {
        playCustomerStatusChime(true);
        toast.error(
          activeOrderCancelReason
            ? `Pesanan dibatalkan: ${activeOrderCancelReason}`
            : "Pesanan Anda telah dibatalkan / kedaluwarsa."
        );
      }
    }
    prevStatusRef.current = curr;
  }, [activeOrderStatus, activeOrderTableName, activeOrderCancelReason]);

  // Polling status order setiap 3 detik tanpa me-reset timer saat payload belum berubah
  React.useEffect(() => {
    if (!activeOrderId || activeOrderSessionExpired) return;
    if (
      activeOrderStatus === "expired" ||
      activeOrderStatus === "cancelled"
    ) {
      return;
    }

    let isInFlight = false;
    let isCancelled = false;

    const pollOnce = async () => {
      if (isCancelled || isInFlight) return;
      if (typeof document !== "undefined" && document.hidden) return;
      isInFlight = true;
      try {
        const res = await getCustomerOrderStatusAction({
          qrToken: data.table.qrToken,
          orderId: activeOrderId,
        });
        const nextOrder = res.order;
        if (!isCancelled && res.ok && nextOrder) {
          setActiveOrder((prev) =>
            prev && areTrackingOrdersEqual(prev, nextOrder) ? prev : nextOrder
          );
        }
      } finally {
        isInFlight = false;
      }
    };

    const pollInterval = window.setInterval(() => {
      void pollOnce();
    }, 3000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void pollOnce();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isCancelled = true;
      window.clearInterval(pollInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [
    activeOrderId,
    activeOrderStatus,
    activeOrderSessionExpired,
    data.table.qrToken,
  ]);

  // Begitu status mencapai SERVED, hitung mundur 8 detik secara stabil hingga sesi dikunci
  React.useEffect(() => {
    if (
      !activeOrderId ||
      activeOrderStatus !== "served" ||
      activeOrderSessionExpired
    ) {
      return;
    }

    setServedExpireCountdown((prev) => (prev === null ? 8 : prev));
    const timer = window.setInterval(() => {
      setServedExpireCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(timer);
          void (async () => {
            const res = await getCustomerOrderStatusAction({
              qrToken: data.table.qrToken,
              orderId: activeOrderId,
              acknowledgeServed: true,
            });
            if (typeof window !== "undefined") {
              window.sessionStorage.removeItem(storageKey);
            }
            if (res.ok && res.order) {
              setActiveOrder(res.order);
            } else {
              setActiveOrder((curr) =>
                curr ? { ...curr, sessionExpired: true } : null
              );
            }
          })();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    activeOrderId,
    activeOrderStatus,
    activeOrderSessionExpired,
    data.table.qrToken,
    storageKey,
  ]);

  const categoryNameMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const c of data.categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [data.categories]);

  const filteredProducts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.products.filter((p) => {
      if (selectedCategoryId !== "ALL" && p.category_id !== selectedCategoryId) {
        return false;
      }
      if (q.length > 0 && !p.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.products, selectedCategoryId, searchQuery]);

  // Pengelompokan produk per kategori untuk tampilan katalog ala e-menu modern
  const groupedSections = React.useMemo(() => {
    const sections: Array<{
      id: string;
      title: string;
      items: ProductRow[];
    }> = [];

    if (selectedCategoryId !== "ALL" || searchQuery.trim().length > 0) {
      if (filteredProducts.length > 0) {
        const title =
          selectedCategoryId !== "ALL"
            ? categoryNameMap.get(selectedCategoryId) ?? "Daftar Menu"
            : `Hasil Pencarian "${searchQuery.trim()}"`;
        sections.push({
          id: "filtered",
          title,
          items: filteredProducts,
        });
      }
      return sections;
    }

    const usedIds = new Set<string>();
    for (const cat of data.categories) {
      const catItems = data.products.filter((p) => p.category_id === cat.id);
      if (catItems.length > 0) {
        sections.push({
          id: cat.id,
          title: cat.name,
          items: catItems,
        });
        for (const it of catItems) {
          usedIds.add(it.id);
        }
      }
    }

    const remaining = data.products.filter((p) => !usedIds.has(p.id));
    if (remaining.length > 0) {
      sections.push({
        id: "others",
        title: "Menu Lainnya",
        items: remaining,
      });
    }

    return sections;
  }, [
    data.categories,
    data.products,
    filteredProducts,
    selectedCategoryId,
    searchQuery,
    categoryNameMap,
  ]);

  const cartTotals = React.useMemo(() => {
    if (cart.length === 0) {
      return null;
    }
    return calculateOrderTotals({
      items: cart.map((c) => ({
        unitPrice: c.unitPrice,
        qty: c.qty,
      })),
      config: data.outlet.taxConfig,
    });
  }, [cart, data.outlet.taxConfig]);

  const totalItemsInCart = React.useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  const totalQtyByProduct = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cart) {
      map.set(c.product.id, (map.get(c.product.id) ?? 0) + c.qty);
    }
    return map;
  }, [cart]);

  const categoryThumbnailMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const p of data.products) {
      if (p.image_url && !map.has(p.category_id)) {
        map.set(p.category_id, p.image_url);
      }
    }
    return map;
  }, [data.products]);

  function addConfiguredItemToCart(params: {
    product: ProductRow;
    selectedOptionIds: string[];
    selectedAddons: OrderItemAddonSnapshot[];
    unitPrice: number;
    qty: number;
    note: string;
  }) {
    if (!params.product.is_available) return;
    const canonicalAddonKey = [...params.selectedOptionIds].sort().join(",");
    const cleanNote = params.note.trim();
    const cartItemId = `${params.product.id}::${canonicalAddonKey}::${cleanNote}`;

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.cartItemId === cartItemId);
      if (idx === -1) {
        return [
          ...prev,
          {
            cartItemId,
            product: params.product,
            selectedOptionIds: [...params.selectedOptionIds].sort(),
            selectedAddons: params.selectedAddons,
            unitPrice: params.unitPrice,
            qty: Math.min(50, params.qty),
            note: cleanNote,
          },
        ];
      }
      return prev.map((item, i) =>
        i === idx
          ? { ...item, qty: Math.min(50, item.qty + params.qty) }
          : item
      );
    });
  }

  function addQuickItemToCart(product: ProductRow) {
    addConfiguredItemToCart({
      product,
      selectedOptionIds: [],
      selectedAddons: [],
      unitPrice: product.price,
      qty: 1,
      note: "",
    });
  }

  function updateCartQty(cartItemId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartItemId === cartItemId
            ? { ...item, qty: Math.min(50, item.qty + delta) }
            : item
        )
        .filter((item) => item.qty > 0)
    );
  }

  function updateSingleVariantQty(productId: string, delta: number) {
    setCart((prev) => {
      const targetIdx = prev.findIndex((i) => i.product.id === productId);
      if (targetIdx === -1) return prev;
      return prev
        .map((item, i) =>
          i === targetIdx
            ? { ...item, qty: Math.min(50, item.qty + delta) }
            : item
        )
        .filter((item) => item.qty > 0);
    });
  }

  function removeFromCart(cartItemId: string) {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  }

  function updateCartNote(cartItemId: string, note: string) {
    setCart((prev) =>
      prev.map((item) =>
        item.cartItemId === cartItemId ? { ...item, note } : item
      )
    );
  }

  function handleJumpToCategory(categoryId: string) {
    setMenuSheetOpen(false);
    if (categoryId === "ALL") {
      setSelectedCategoryId("ALL");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (selectedCategoryId === "ALL" && searchQuery.trim().length === 0) {
      const el = document.getElementById(`menu-section-${categoryId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }

    setSelectedCategoryId(categoryId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleSubmitOrder() {
    if (cart.length === 0) {
      toast.error("Pilih minimal 1 menu terlebih dahulu.");
      setViewStep("menu");
      return;
    }

    const effectivePaymentChoice: PaymentMethod = "cash";

    startTransition(async () => {
      const res = await createCustomerOrderAction({
        qrToken: data.table.qrToken,
        paymentChoice: effectivePaymentChoice,
        idempotencyKey,
        items: cart.map((c) => ({
          productId: c.product.id,
          qty: c.qty,
          note: c.note.trim() || null,
          addonOptionIds: c.selectedOptionIds,
        })),
      });

      if (!res.ok || !res.order) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setCart([]);
      setViewStep("menu");
      setIdempotencyKey(generateClientIdempotencyKey(data.table.tableNo));
      setActiveOrder(res.order);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(storageKey, res.order.orderId);
      }
    });
  }

  function handleConfirmQrisPaid() {
    if (!activeOrder) return;
    startTransition(async () => {
      const res = await confirmCustomerQrisPaidAction({
        qrToken: data.table.qrToken,
        orderId: activeOrder.orderId,
      });
      if (!res.ok || !res.order) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      setActiveOrder(res.order);
    });
  }

  function handleStartNewOrder() {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(storageKey);
    }
    setActiveOrder(null);
    setViewStep("landing");
    setServedExpireCountdown(null);
    setIdempotencyKey(generateClientIdempotencyKey(data.table.tableNo));
  }

  // ==========================================================================
  // TAMPILAN 1: SESI PEMANTAUAN SUDAH BERAKHIR (SETELAH DISAJIKAN / SERVED)
  // ==========================================================================
  if (activeOrder && activeOrder.sessionExpired) {
    return (
      <main className="min-h-screen bg-[#F4F7FA] flex items-center justify-center px-4 py-8">
        <Card className="w-full max-w-md rounded-2xl border-2 border-[#1E88E5] bg-white shadow-sm">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[#1E88E5] text-lg font-bold text-white">
              ✓
            </div>
            <CardTitle className="text-xl text-slate-900">
              Sesi Pesanan #{activeOrder.orderNo} Telah Selesai
            </CardTitle>
            <CardDescription className="text-slate-600">
              Pesanan Anda di <strong>{activeOrder.tableName}</strong> sudah
              selesai disajikan dan halaman pemantauan pesanan ini telah
              berakhir (<em>expired</em>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              type="button"
              className="h-12 w-full rounded-xl bg-[#1E88E5] hover:bg-[#1976D2] text-white font-bold"
              onClick={handleStartNewOrder}
            >
              Pesan Menu Tambahan di {data.table.name}
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  // ==========================================================================
  // TAMPILAN 2: LAYAR STATUS & INSTRUKSI PEMBAYARAN REAL-TIME
  // ==========================================================================
  if (activeOrder) {
    const isPendingOpenBill =
      activeOrder.isOpenBill && activeOrder.status === "pending";
    const steps: Array<{
      key: "pending" | "paid";
      label: string;
      desc: string;
    }> = [
      {
        key: "pending",
        label: activeOrder.isOpenBill
          ? "1. Open Bill Aktif — Bayar Nanti di Kasir"
          : "1. Menunggu Pembayaran di Kasir",
        desc: activeOrder.isOpenBill
          ? `Kasir mengaktifkan Open Bill untuk ${activeOrder.tableName}. Pembayaran dilakukan nanti di Kasir.`
          : activeOrder.paymentChoice === "qris"
            ? activeOrder.customerClaimedPaidAt
              ? `Kasir sedang mencocokkan pembayaran QRIS ${activeOrder.tableName} sebesar ${formatRupiah(activeOrder.total)}.`
              : "Scan/simpan QRIS di bawah lalu tekan 'Saya Sudah Bayar'."
            : `Silakan lakukan pembayaran di Kasir dengan menyebutkan ${activeOrder.tableName}.`,
      },
      {
        key: "paid",
        label: isPendingOpenBill
          ? "2. Sedang Diproses Kitchen"
          : "2. Pembayaran Sesuai — Sedang Dimasak",
        desc: isPendingOpenBill
          ? "Pesanan Open Bill Anda sedang disiapkan Kitchen."
          : "Pembayaran Anda telah diverifikasi Kasir dan pesanan sedang disiapkan Kitchen.",
      },
    ];

    const currentStepIdx =
      activeOrder.status === "paid" ||
      activeOrder.status === "ready" ||
      activeOrder.status === "served" ||
      isPendingOpenBill
        ? 1
        : 0;

    return (
      <div className="min-h-screen bg-[#F4F7FA] px-4 py-6 text-slate-900">
        <main className="mx-auto max-w-md space-y-4">
          {/* Header Identitas Meja & Order */}
          <Card className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <Badge className="rounded-full bg-[#1E88E5] text-white px-3.5 py-1 text-xs font-bold">
                  {activeOrder.tableName}
                </Badge>
                <Badge
                  variant={
                    activeOrder.status === "paid" ||
                    activeOrder.status === "ready" ||
                    activeOrder.status === "served" ||
                    isPendingOpenBill
                      ? "success"
                      : activeOrder.status === "pending"
                        ? "warning"
                        : "destructive"
                  }
                >
                  {isPendingOpenBill
                    ? "OPEN BILL"
                    : activeOrder.status.toUpperCase()}
                </Badge>
              </div>
              <CardTitle className="pt-2 text-lg font-extrabold text-slate-900">
                Nomor Order: #{activeOrder.orderNo}
              </CardTitle>
              <CardDescription className="text-slate-500">
                {activeOrder.outletName} &bull;{" "}
                {formatDateTimeWIB(activeOrder.createdAt)}
              </CardDescription>
            </CardHeader>
          </Card>

          {/* Pengumuman Jika Order EXPIRED atau CANCELLED */}
          {activeOrder.status === "expired" ? (
            <Card className="rounded-2xl border-rose-300 bg-rose-50">
              <CardHeader>
                <CardTitle className="text-base text-rose-900">
                  Waktu Pembayaran Habis (Kedaluwarsa 15 Menit)
                </CardTitle>
                <CardDescription className="text-rose-800">
                  Pesanan #{activeOrder.orderNo} otomatis dibatalkan karena
                  melewati batas waktu pembayaran 15 menit.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  type="button"
                  className="h-11 w-full rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
                  onClick={handleStartNewOrder}
                >
                  Pesan Ulang Sekarang
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {activeOrder.status === "cancelled" ? (
            <Card className="rounded-2xl border-rose-300 bg-rose-50">
              <CardHeader>
                <CardTitle className="text-base text-rose-900">
                  {(activeOrder.cancelReason ?? "")
                    .toLowerCase()
                    .includes("habis")
                    ? "Mohon Maaf, Menu yang Dipesan Baru Saja Habis"
                    : "Pesanan Dibatalkan"}
                </CardTitle>
                <CardDescription className="text-rose-800 space-y-1">
                  <span className="block">
                    Informasi Kasir:{" "}
                    <strong>
                      {activeOrder.cancelReason ?? "Dibatalkan oleh Kasir"}
                    </strong>
                  </span>
                  <span className="block text-xs">
                    Silakan hubungi Kasir bila perlu bantuan lebih lanjut, atau
                    langsung buat pesanan baru di bawah ini.
                  </span>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  type="button"
                  className="h-11 w-full rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
                  onClick={handleStartNewOrder}
                >
                  Pilih Menu Lain / Pesan Ulang Sekarang
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* Kotak Pembayaran saat Status masih PENDING */}
          {activeOrder.status === "pending" ? (
            <Card className="rounded-2xl border-2 border-[#1E88E5] bg-white shadow-sm">
              <CardHeader className="text-center pb-3">
                {activeOrder.isOpenBill ? (
                  <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-emerald-100 px-4 py-1.5 text-xs font-extrabold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    <span>OPEN BILL AKTIF — BAYAR NANTI DI KASIR</span>
                  </div>
                ) : activeOrder.expiresAt ? (
                  <div className="mx-auto flex w-full max-w-xs flex-col items-center gap-1 rounded-2xl border-2 border-amber-300 bg-amber-50 px-5 py-3.5 text-amber-950 shadow-xs">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-800">
                      <Clock className="h-4 w-4 text-amber-700" />
                      <span>Batas Waktu Bayar</span>
                    </div>
                    <div className="font-mono text-4xl sm:text-5xl font-black tracking-tight tabular-nums text-amber-950 leading-none">
                      <OrderCountdownText expiresAtIso={activeOrder.expiresAt} />
                    </div>
                  </div>
                ) : null}

                <CardTitle className="pt-2 text-2xl font-extrabold text-slate-900">
                  {formatRupiah(activeOrder.total)}
                </CardTitle>
                <CardDescription className="text-slate-600">
                  Sebutkan di Kasir:{" "}
                  <strong className="text-slate-900">
                    {activeOrder.tableName} &bull; Order #{activeOrder.orderNo}
                  </strong>
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                {activeOrder.paymentChoice === "qris" ? (
                  <div className="space-y-4 text-center">
                    {activeOrder.qrisSvg ? (
                      <div className="mx-auto flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                        <Badge variant="outline" className="mb-1 text-[11px] font-bold">
                          QRIS PEMBAYARAN TOKO
                        </Badge>
                        <p className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                          {activeOrder.qrisMerchantName}
                        </p>
                        <div className="my-3 flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
                          {activeOrder.qrisSvg.startsWith("data:image/") ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={activeOrder.qrisSvg}
                              alt="QRIS Toko"
                              className="h-56 w-56 object-contain"
                            />
                          ) : (
                            <div
                              className="h-56 w-56"
                              dangerouslySetInnerHTML={{
                                __html: activeOrder.qrisSvg,
                              }}
                            />
                          )}
                        </div>
                      </div>
                    ) : null}

                    {activeOrder.customerClaimedPaidAt ? (
                      <div className="rounded-xl border border-sky-300 bg-[#EBF5FF] p-4 text-left text-sm text-sky-950">
                        <p className="flex items-center gap-1.5 font-bold">
                          <CheckCircle2 className="h-4 w-4 text-[#1E88E5]" />
                          Konfirmasi Pembayaran Terkirim ke Kasir
                        </p>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="lg"
                        className="h-12 w-full rounded-xl bg-[#1E88E5] hover:bg-[#1976D2] text-white font-bold"
                        disabled={isPending}
                        onClick={handleConfirmQrisPaid}
                      >
                        {isPending
                          ? "Mengirim Konfirmasi..."
                          : "Saya Sudah Bayar QRIS"}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-950 space-y-2">
                    <div className="flex items-center gap-2 font-extrabold text-amber-900">
                      <Banknote className="h-4 w-4 shrink-0" />
                      <span>Instruksi Pembayaran di Kasir</span>
                    </div>
                    <p className="text-xs leading-relaxed text-amber-900">
                      {activeOrder.isOpenBill ? (
                        <>
                          Pesanan Anda sudah masuk sebagai{" "}
                          <strong>Open Bill</strong> (tanpa batas waktu 15
                          menit). Pembayaran dilakukan di Kasir dengan
                          menyebutkan{" "}
                          <strong>{activeOrder.tableName}</strong> (Order{" "}
                          <strong>#{activeOrder.orderNo}</strong>) sebesar{" "}
                          <strong>{formatRupiah(activeOrder.total)}</strong>.
                        </>
                      ) : (
                        <>
                          Silakan menuju ke meja Kasir dalam waktu{" "}
                          <strong>
                            <OrderCountdownText
                              expiresAtIso={activeOrder.expiresAt}
                            />
                          </strong>{" "}
                          dan tunjukkan nomor pesanan{" "}
                          <strong>#{activeOrder.orderNo}</strong> untuk{" "}
                          <strong>{activeOrder.tableName}</strong> dengan total{" "}
                          <strong>{formatRupiah(activeOrder.total)}</strong>.
                        </>
                      )}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          {/* Pengumuman Saat Sudah SERVED */}
          {activeOrder.status === "served" ? (
            <Card className="rounded-2xl border-2 border-[#1E88E5] bg-[#EBF5FF]">
              <CardHeader>
                <CardTitle className="text-base text-slate-900">
                  Pesanan Sudah Disajikan di {activeOrder.tableName}!
                </CardTitle>
                <CardDescription className="text-slate-700">
                  Selamat menikmati hidangan Anda. Halaman pemantauan pesanan
                  ini otomatis selesai dalam{" "}
                  <strong>{servedExpireCountdown ?? 5} detik</strong>.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : null}

          {/* Tahapan Progres Pesanan Real-time */}
          {activeOrder.status !== "expired" &&
          activeOrder.status !== "cancelled" ? (
            <Card className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-extrabold text-slate-900">
                  Status Perjalanan Pesanan Anda
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Halaman ini memperbarui status secara otomatis setiap beberapa
                  detik.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {steps.map((step, idx) => {
                  const isDone = idx < currentStepIdx;
                  const isCurrent = idx === currentStepIdx;

                  return (
                    <div
                      key={step.key}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isCurrent
                          ? "border-[#1E88E5] bg-[#1E88E5] text-white"
                          : isDone
                            ? "border-sky-200 bg-[#EBF5FF] text-slate-900"
                            : "border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      <p className="text-sm font-bold">{step.label}</p>
                      <p
                        className={`mt-0.5 text-xs ${
                          isCurrent
                            ? "text-sky-50"
                            : isDone
                              ? "text-[#1976D2]"
                              : "text-slate-400"
                        }`}
                      >
                        {step.desc}
                      </p>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {/* Ringkasan Item yang Dipesan (Snapshot) */}
          <Card className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-extrabold text-slate-900">
                Rincian Pesanan
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Pesanan yang sudah terkirim dikunci; jika ada revisi sebelum
                bayar, silakan hubungi Kasir.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="divide-y divide-slate-100">
                {activeOrder.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {item.qty}x {item.product_name}
                      </p>
                      {item.note ? (
                        <p className="text-xs text-slate-500">
                          Catatan: {item.note}
                        </p>
                      ) : null}
                    </div>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatRupiah(item.line_total)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-1 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatRupiah(activeOrder.subtotal)}</span>
                </div>
                {activeOrder.discount > 0 ? (
                  <div className="flex justify-between text-emerald-700">
                    <span>Diskon</span>
                    <span>-{formatRupiah(activeOrder.discount)}</span>
                  </div>
                ) : null}
                {activeOrder.serviceAmount > 0 ? (
                  <div className="flex justify-between text-slate-600">
                    <span>Service ({activeOrder.serviceRate}%)</span>
                    <span>{formatRupiah(activeOrder.serviceAmount)}</span>
                  </div>
                ) : null}
                {activeOrder.taxAmount > 0 ? (
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Pajak ({activeOrder.taxRate}%
                      {activeOrder.priceIncludesTax ? " termasuk" : ""})
                    </span>
                    <span>{formatRupiah(activeOrder.taxAmount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between pt-1.5 text-base font-extrabold text-slate-900">
                  <span>Total</span>
                  <span>{formatRupiah(activeOrder.total)}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  if (!data.outlet.isShiftOpen) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5F6F8] px-4 py-8">
        <Card className="w-full max-w-md border-amber-300 bg-white shadow-lg">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Clock className="h-7 w-7" />
            </div>
            <CardTitle className="text-xl font-extrabold text-slate-900">
              {data.outlet.name} Sedang Tutup Shift
            </CardTitle>
            <CardDescription className="text-sm text-slate-600">
              Pesanan meja untuk sementara dinonaktifkan karena kasir belum membuka shift / menginput Kas Awal. Silakan hubungi kasir atau coba beberapa saat lagi.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  // ==========================================================================
  // TAMPILAN 3A-0: LANDING PAGE SEBELUM PILIH MENU
  // ==========================================================================
  if (viewStep === "landing") {
    return (
      <CustomerLandingPage
        data={data}
        onEnterMenu={() => setViewStep("menu")}
      />
    );
  }

  // ==========================================================================
  // TAMPILAN 3B: HALAMAN DETAIL PESANAN & PILIHAN PEMBAYARAN
  // ==========================================================================
  if (viewStep === "detail" && cart.length > 0 && cartTotals) {
    return (
      <CustomerCheckoutDetail
        outletName={data.outlet.name}
        tableName={data.table.name}
        cart={cart}
        totals={cartTotals}
        isPending={isPending}
        onBackToMenu={() => setViewStep("menu")}
        onChangeQty={updateCartQty}
        onRemoveItem={removeFromCart}
        onChangeNote={updateCartNote}
        onSubmitOrder={handleSubmitOrder}
      />
    );
  }

  // ==========================================================================
  // TAMPILAN 3A: JELAJAH MENU MODERN ALA GAMBAR 1 + ADD-ON MODAL
  // ==========================================================================
  const featuredBanner = data.outlet.landingBanners[0] ?? null;
  const activeSectionTitle =
    selectedCategoryId === "ALL"
      ? "Menu Pilihan"
      : (categoryNameMap.get(selectedCategoryId) ?? "Menu Pilihan");

  return (
    <div className="min-h-screen bg-[#F5F6F8] pb-40 text-slate-900">
      {/* Sticky Minimalist Header ala Gambar 1 */}
      <header className="sticky top-0 z-20 bg-[#F5F6F8]/95 backdrop-blur-md">
        <div className="mx-auto max-w-2xl px-4 pt-3.5 pb-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {/* Kiri: Tombol Kembali & Tombol Search */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewStep("landing")}
                aria-label="Kembali ke halaman sambutan"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-700 shadow-2xs border border-slate-200/70 hover:bg-slate-50 active:scale-95 transition cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                aria-label="Cari menu"
                className={`flex h-11 w-11 items-center justify-center rounded-full shadow-2xs border transition cursor-pointer ${
                  searchOpen || searchQuery
                    ? "border-[#1E88E5] bg-[#1E88E5] text-white"
                    : "border-slate-200/70 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Search className="h-4 w-4" />
              </button>
            </div>

            {/* Tengah: Outlet & Nomor Meja */}
            <div className="min-w-0 text-center px-2">
              <p className="text-[11px] font-medium text-slate-400 truncate">
                {data.outlet.name}
              </p>
              <p className="text-sm font-extrabold text-slate-900 truncate flex items-center justify-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1E88E5]" />
                <span>{data.table.name}</span>
              </p>
            </div>

            {/* Kanan: Avatar Logo Outlet + Indikator Aktif */}
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200/80 bg-white p-1.5 shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.outlet.logoUrl}
                alt={data.outlet.name}
                className="h-full w-full rounded-full object-contain"
              />
              <span
                className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"
                style={{ backgroundColor: data.outlet.themeColor || "#1E88E5" }}
              />
            </div>
          </div>

          {/* Search Bar Expandable */}
          {(searchOpen || searchQuery.length > 0) && (
            <div className="relative animate-in fade-in slide-in-from-top-1 duration-150">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari makanan, minuman, atau topping..."
                className="h-11 w-full rounded-full border border-slate-200 bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-[#1E88E5] focus:outline-none transition"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                aria-label="Tutup pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content ala Gambar 1 */}
      <main className="mx-auto max-w-2xl px-4 pt-2 space-y-4">
        {/* Bar Judul Besar + Lihat Semua */}
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            {activeSectionTitle}
          </h1>
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId("ALL");
              setSearchQuery("");
              setSearchOpen(false);
            }}
            className="text-xs font-semibold text-slate-400 hover:text-[#1E88E5] transition cursor-pointer py-1 px-2"
          >
            Lihat Semua
          </button>
        </div>

        {/* Chip Kategori Horizontal Bergambar ala Gambar 1 */}
        <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setSelectedCategoryId("ALL")}
            className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full pl-2 pr-4 text-xs font-bold transition cursor-pointer ${
              selectedCategoryId === "ALL"
                ? "bg-[#1E88E5] text-white shadow-sm"
                : "bg-white text-slate-700 border border-slate-200/70 hover:bg-slate-50"
            }`}
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full ${
                selectedCategoryId === "ALL"
                  ? "bg-white/20 text-white"
                  : "bg-[#EBF5FF] text-[#1E88E5]"
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
            </span>
            <span>Semua Menu</span>
          </button>

          {data.categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            const thumbUrl = categoryThumbnailMap.get(cat.id);
            const lower = cat.name.toLowerCase();
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full pl-2 pr-4 text-xs font-bold transition cursor-pointer ${
                  isSelected
                    ? "bg-[#1E88E5] text-white shadow-sm"
                    : "bg-white text-slate-700 border border-slate-200/70 hover:bg-slate-50"
                }`}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100">
                  {thumbUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={thumbUrl}
                      alt={cat.name}
                      className="h-full w-full object-cover"
                    />
                  ) : lower.includes("kopi") || lower.includes("coffee") ? (
                    <Coffee className="h-3.5 w-3.5 text-amber-700" />
                  ) : lower.includes("minum") || lower.includes("tea") ? (
                    <CupSoda className="h-3.5 w-3.5 text-[#1E88E5]" />
                  ) : lower.includes("ramen") || lower.includes("mie") ? (
                    <Soup className="h-3.5 w-3.5 text-orange-600" />
                  ) : (
                    <UtensilsCrossed className="h-3.5 w-3.5 text-slate-500" />
                  )}
                </span>
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>

        {/* Kartu Banner Gelap Modern ala Gambar 1 (Data Real Outlet) */}
        {!searchQuery.trim() && selectedCategoryId === "ALL" && (
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#13294B] to-[#1976D2] p-4 sm:p-5 text-white shadow-md">
            <div className="flex items-center justify-between gap-4">
              {featuredBanner ? (
                <div className="h-20 w-24 sm:h-24 sm:w-32 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={featuredBanner.imageUrl}
                    alt={featuredBanner.caption || data.outlet.name}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.outlet.logoUrl}
                    alt={data.outlet.name}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1">
                <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-100">
                  {data.outlet.name} &bull; {data.table.name}
                </span>
                <p className="text-base sm:text-lg font-extrabold leading-snug line-clamp-2">
                  {featuredBanner?.caption ||
                    data.outlet.landingTagline ||
                    "Pesan Langsung dari Meja Anda"}
                </p>
                <p className="text-xs text-sky-100/85">
                  Jam Buka: {data.outlet.operatingHours}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Daftar Menu Grid 2 Kolom Modern */}
        {groupedSections.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-bold text-slate-700">
              Menu tidak ditemukan
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Coba kata kunci lain atau tampilkan semua kategori menu.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 h-10 rounded-full"
              onClick={() => {
                setSearchQuery("");
                setSearchOpen(false);
                setSelectedCategoryId("ALL");
              }}
            >
              Tampilkan Semua Menu
            </Button>
          </div>
        ) : (
          <div className="space-y-6 pt-1">
            {groupedSections.map((section) => (
              <section
                key={section.id}
                id={`menu-section-${section.id}`}
                className="scroll-mt-36 space-y-3"
              >
                {(groupedSections.length > 1 || searchQuery.trim().length > 0) && (
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-sm font-extrabold tracking-tight text-slate-900">
                      {section.title}
                    </h2>
                    <span className="text-xs font-semibold text-slate-400">
                      {section.items.length} menu
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  {section.items.map((product) => {
                    const hasAddons =
                      (data.addonsByProduct[product.id]?.length ?? 0) > 0;
                    const totalQtyInCart =
                      totalQtyByProduct.get(product.id) ?? 0;

                    return (
                      <CustomerMenuItemCard
                        key={product.id}
                        product={product}
                        categoryName={
                          categoryNameMap.get(product.category_id) ?? ""
                        }
                        hasAddons={hasAddons}
                        totalQtyInCart={totalQtyInCart}
                        onQuickAdd={addQuickItemToCart}
                        onOpenOptions={(prod) => setPickerProduct(prod)}
                        onChangeSingleVariantQty={updateSingleVariantQty}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Modal / Bottom Sheet Pilih Add-On & Catatan */}
      <ProductAddonPickerModal
        product={pickerProduct}
        categoryName={
          pickerProduct
            ? categoryNameMap.get(pickerProduct.category_id)
            : undefined
        }
        groups={
          pickerProduct ? (data.addonsByProduct[pickerProduct.id] ?? []) : []
        }
        onClose={() => setPickerProduct(null)}
        onConfirm={(payload) => {
          addConfiguredItemToCart(payload);
          toast.success(`${payload.product.name} ditambahkan ke keranjang.`);
          setPickerProduct(null);
        }}
      />

      {/* Drawer Daftar Kategori Cepat saat Tombol Melayang "Menu" Diklik */}
      {menuSheetOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMenuSheetOpen(false)}
          />
          <div className="fixed inset-x-0 bottom-24 z-50 mx-auto max-w-sm px-4 animate-in fade-in slide-in-from-bottom-3 duration-150">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <span className="text-sm font-extrabold text-slate-900">
                  Pilih Kategori Menu
                </span>
                <button
                  type="button"
                  onClick={() => setMenuSheetOpen(false)}
                  aria-label="Tutup daftar kategori"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                <button
                  type="button"
                  onClick={() => handleJumpToCategory("ALL")}
                  className={`flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-bold transition cursor-pointer ${
                    selectedCategoryId === "ALL"
                      ? "bg-[#EBF5FF] text-[#1E88E5]"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>Semua Menu</span>
                  <span className="text-xs text-slate-400">
                    {data.products.length}
                  </span>
                </button>
                {data.categories.map((cat) => {
                  const count = data.products.filter(
                    (p) => p.category_id === cat.id
                  ).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleJumpToCategory(cat.id)}
                      className={`flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold transition cursor-pointer ${
                        selectedCategoryId === cat.id
                          ? "bg-[#EBF5FF] text-[#1E88E5] font-bold"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{cat.name}</span>
                      <span className="text-xs text-slate-400">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Floating Bottom Action Stack: Tombol "Menu" + Bar Keranjang Melayang ala Gambar 2 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-2.5 px-4 pb-4">
          {/* Tombol Pill "Menu" di Tengah Atas Bar Keranjang */}
          {data.categories.length > 0 && (
            <button
              type="button"
              onClick={() => setMenuSheetOpen((prev) => !prev)}
              className="pointer-events-auto inline-flex h-11 items-center gap-2 rounded-full bg-slate-900 hover:bg-slate-800 px-4 text-xs font-extrabold text-white shadow-[0_6px_18px_rgba(15,23,42,0.3)] active:scale-95 transition cursor-pointer"
            >
              <Utensils className="h-3.5 w-3.5" />
              <span>Menu</span>
            </button>
          )}

          {/* Floating Cart Bar (Muncul Saat Ada Item di Keranjang) */}
          {cart.length > 0 && cartTotals ? (
            <div className="pointer-events-auto flex w-full items-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewStep("detail")}
                className="flex min-h-14 flex-1 items-center justify-between gap-3 rounded-full bg-[#1E88E5] hover:bg-[#1976D2] px-5 py-2.5 text-left text-white shadow-[0_10px_28px_rgba(30,136,229,0.38)] active:scale-[0.99] transition cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-extrabold leading-tight flex items-center gap-1.5">
                    <span>{totalItemsInCart} item</span>
                    <span className="text-xs font-medium text-sky-100">
                      &bull; Lihat Detail
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] font-medium text-sky-100/95">
                    {data.outlet.name} &bull; {data.table.name}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-base font-black tracking-tight tabular-nums">
                    {formatRupiah(cartTotals.total)}
                  </span>
                  <ChevronRight className="h-4 w-4 text-sky-100" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setViewStep("detail")}
                aria-label={`Buka keranjang (${totalItemsInCart} item)`}
                className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-[#1E88E5]/20 bg-white text-[#1E88E5] shadow-[0_8px_22px_rgba(15,23,42,0.12)] hover:bg-[#EBF5FF] active:scale-95 transition cursor-pointer"
              >
                <ShoppingBag className="h-6 w-6" />
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1976D2] px-1 text-[10px] font-extrabold text-white shadow">
                  {totalItemsInCart}
                </span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
