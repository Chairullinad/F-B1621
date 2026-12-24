"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { PublicProfileShell } from "@/components/profile/public-profile-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { calculateOrderTotals, formatRupiah } from "@/lib/money";
import type {
  DemoMenuProduct,
  PublicDemoContextData,
} from "@/server/demo";

type DemoPaymentMethod = "qris" | "va_bank" | "ewallet" | "cash";
type DemoOrderType = "dine_in" | "takeaway";
type DemoOrderLifecycle = "pending" | "paid" | "ready" | "served";

interface DemoCartLine {
  key: string;
  product: DemoMenuProduct;
  temperature: "Ice" | "Hot" | null;
  qty: number;
  note: string;
}

const PAYMENT_OPTIONS: ReadonlyArray<{
  id: DemoPaymentMethod;
  label: string;
  subtitle: string;
  badge: string;
}> = [
  {
    id: "qris",
    label: "QRIS (Scan QR Dinamis)",
    subtitle: "Scan via GoPay, OVO, DANA, ShopeePay, BCA/Mandiri/BRI Mobile",
    badge: "Instan",
  },
  {
    id: "va_bank",
    label: "Virtual Account Bank",
    subtitle: "BCA / BRI / BNI / Mandiri / Permata Virtual Account",
    badge: "Transfer VA",
  },
  {
    id: "ewallet",
    label: "E-Wallet / Retail Outlet",
    subtitle: "OVO / DANA / LinkAja / Alfamart / Indomaret",
    badge: "Online",
  },
  {
    id: "cash",
    label: "Bayar Tunai di Kasir",
    subtitle: "Bayar langsung ke kasir dalam 15 menit",
    badge: "Kasir",
  },
];

export function IpaymuDemoExperience({
  data,
}: {
  data: PublicDemoContextData;
}) {
  const categories = React.useMemo(() => {
    const unique = Array.from(new Set(data.products.map((p) => p.categoryName)));
    return ["Semua", ...unique];
  }, [data.products]);

  const [selectedCategory, setSelectedCategory] = React.useState("Semua");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [orderType, setOrderType] = React.useState<DemoOrderType>("dine_in");
  const [customerName, setCustomerName] = React.useState("Tim Verifikasi");
  const [paymentMethod, setPaymentMethod] =
    React.useState<DemoPaymentMethod>("qris");

  const [selectedTemps, setSelectedTemps] = React.useState<
    Record<string, "Ice" | "Hot">
  >({});

  const [cart, setCart] = React.useState<DemoCartLine[]>(() => {
    const first = data.products[0];
    if (!first) return [];
    const temp = first.supportsTemperature ? "Ice" : null;
    return [
      {
        key: `${first.id}::${temp ?? "std"}`,
        product: first,
        temperature: temp,
        qty: 1,
        note: "",
      },
    ];
  });

  const [activeOrder, setActiveOrder] = React.useState<{
    orderNo: string;
    createdAtText: string;
    customerName: string;
    orderType: DemoOrderType;
    paymentMethod: DemoPaymentMethod;
    paymentCode: string;
    status: DemoOrderLifecycle;
    items: DemoCartLine[];
    totals: ReturnType<typeof calculateOrderTotals>;
  } | null>(null);

  const filteredProducts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.products.filter((item) => {
      const matchCat =
        selectedCategory === "Semua" || item.categoryName === selectedCategory;
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [data.products, selectedCategory, searchQuery]);

  const cartTotals = React.useMemo(
    () =>
      calculateOrderTotals({
        items: cart.map((line) => ({
          unitPrice: line.product.price,
          qty: line.qty,
        })),
        discount: { type: "none" },
        config: data.taxConfig,
      }),
    [cart, data.taxConfig]
  );

  function addProductToCart(product: DemoMenuProduct) {
    const temp = product.supportsTemperature
      ? (selectedTemps[product.id] ?? "Ice")
      : null;
    const key = `${product.id}::${temp ?? "std"}`;

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.key === key);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [...prev, { key, product, temperature: temp, qty: 1, note: "" }];
    });
  }

  function updateCartQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, qty: item.qty + delta } : item
        )
        .filter((item) => item.qty > 0)
    );
  }

  function handleSubmitDemoCheckout() {
    if (cart.length === 0) return;
    const randomSuffix = String(Math.floor(1000 + Math.random() * 9000));
    const orderNo = `DEMO-${randomSuffix}`;
    const paymentCode =
      paymentMethod === "va_bank"
        ? `88901621${randomSuffix}`
        : paymentMethod === "ewallet"
          ? `IPAY-EW-${randomSuffix}`
          : paymentMethod === "qris"
            ? `QRIS-1621-${randomSuffix}`
            : `CASH-${randomSuffix}`;

    const nowText = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date());

    setActiveOrder({
      orderNo,
      createdAtText: `${nowText} WIB`,
      customerName: customerName.trim() || "Pelanggan Demo",
      orderType,
      paymentMethod,
      paymentCode,
      status: "pending",
      items: [...cart],
      totals: cartTotals,
    });
  }

  function handleResetDemo() {
    setActiveOrder(null);
  }

  const totalItemQty = cart.reduce((sum, line) => sum + line.qty, 0);

  return (
    <PublicProfileShell
      branches={data.profileData.branches}
      staffAction={data.staffAction}
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Banner Demo Sandbox */}
        <div className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-gradient-to-r from-sky-50 via-white to-blue-50 dark:from-sky-950/50 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 shadow-2xs">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-[#1B5E86] text-white hover:bg-[#1B5E86]">
                  SIMULASI DEMO PUBLIK — f&amp;b1621
                </Badge>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Aman (Mode Sandbox — Tidak Mengubah Stok Live)
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                Demo Pemesanan &amp; Checkout Digital — {data.outletName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
                Halaman ini disediakan untuk simulasi alur pemesanan pelanggan
                &amp; kasir POS{" "}
                <strong>1621F&amp;B Group ({data.outletAddress})</strong> mulai
                dari pilih menu, rincian tagihan, pemilihan metode pembayaran
                digital, hingga konfirmasi status order &amp; struk transaksi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href="/ketentuan-refund"
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Ketentuan Refund
              </Link>
              <Link
                href="/syarat-ketentuan"
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Syarat &amp; Ketentuan
              </Link>
            </div>
          </div>
        </div>

        {/* Workspace Simulasi: Katalog Menu (Kiri) + Keranjang / Status Bayar Demo (Kanan) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Kolom Kiri: Daftar Menu & Varian */}
          <div className="lg:col-span-7 space-y-4">
            <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
              <CardHeader className="pb-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base font-bold">
                      <UtensilsCrossed className="h-4 w-4 text-[#1B5E86]" />
                      Katalog Menu &amp; Harga Resmi ({data.products.length}{" "}
                      Menu)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Pilih item untuk menambah ke keranjang demo. Minuman
                      mendukung pilihan suhu Ice / Hot.
                    </CardDescription>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari menu kopi, matcha, ramen..."
                    className="min-h-11"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-10 shrink-0 rounded-full px-3.5 text-xs font-bold border transition-colors cursor-pointer ${
                        selectedCategory === cat
                          ? "bg-[#1B5E86] border-[#1B5E86] text-white"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredProducts.map((product) => {
                  const activeTemp = selectedTemps[product.id] ?? "Ice";
                  return (
                    <div
                      key={product.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5 space-y-3"
                    >
                      <div className="space-y-1">
                        <span className="inline-block rounded-md bg-sky-100/80 dark:bg-sky-950/60 px-2 py-0.5 text-[10px] font-bold text-[#1B5E86] dark:text-sky-300">
                          {product.categoryName}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {product.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {product.description}
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        {product.supportsTemperature && (
                          <div className="flex items-center gap-1.5">
                            {(["Ice", "Hot"] as const).map((tempOpt) => (
                              <button
                                key={tempOpt}
                                type="button"
                                onClick={() =>
                                  setSelectedTemps((prev) => ({
                                    ...prev,
                                    [product.id]: tempOpt,
                                  }))
                                }
                                className={`flex-1 min-h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                                  activeTemp === tempOpt
                                    ? "bg-sky-50 border-[#1B5E86] text-[#1B5E86] dark:bg-sky-950/60 dark:text-sky-300"
                                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                                }`}
                              >
                                {tempOpt}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatRupiah(product.price)}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => addProductToCart(product)}
                            className="min-h-11 bg-[#1B5E86] hover:bg-[#164d6e] text-white font-bold"
                          >
                            <Plus className="mr-1 h-4 w-4" />
                            Tambah
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {/* Kolom Kanan: Checkout & Simulasi Pembayaran / Pelacakan Status */}
          <div className="lg:col-span-5 space-y-4">
            {!activeOrder ? (
              <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center justify-between text-base font-bold">
                    <span className="flex items-center gap-2">
                      <ShoppingBag className="h-4 w-4 text-[#1B5E86]" />
                      Keranjang &amp; Checkout Demo
                    </span>
                    <Badge variant="outline" className="tabular-nums">
                      {totalItemQty} item
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Atur tipe pesanan dan pilih kanal pembayaran untuk
                    menjalankan simulasi transaksi.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Tipe Order */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setOrderType("dine_in")}
                      className={`min-h-11 rounded-xl border px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        orderType === "dine_in"
                          ? "bg-[#1B5E86] border-[#1B5E86] text-white"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <Store className="h-4 w-4" />
                      Makan di Tempat (Meja 01)
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderType("takeaway")}
                      className={`min-h-11 rounded-xl border px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        orderType === "takeaway"
                          ? "bg-[#1B5E86] border-[#1B5E86] text-white"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <ShoppingBag className="h-4 w-4" />
                      Takeaway / Bawa Pulang
                    </button>
                  </div>

                  {/* Nama Pelanggan */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="demo-customer-name"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Atas Nama Pemesan (Simulasi)
                    </label>
                    <Input
                      id="demo-customer-name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Tim Verifikasi iPaymu"
                      className="min-h-11"
                    />
                  </div>

                  {/* Item di Keranjang */}
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                    {cart.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        Keranjang kosong. Tambahkan menu di sebelah kiri.
                      </div>
                    ) : (
                      cart.map((line) => (
                        <div
                          key={line.key}
                          className="flex items-center justify-between gap-2 p-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                              {line.product.name}
                              {line.temperature ? ` (${line.temperature})` : ""}
                            </p>
                            <p className="text-slate-500 tabular-nums">
                              {formatRupiah(line.product.price)} &times;{" "}
                              {line.qty} ={" "}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {formatRupiah(line.product.price * line.qty)}
                              </strong>
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`Kurangi ${line.product.name}`}
                              onClick={() => updateCartQty(line.key, -1)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-6 text-center font-bold tabular-nums">
                              {line.qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${line.product.name}`}
                              onClick={() => updateCartQty(line.key, 1)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Pilihan Metode Pembayaran */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-[#1B5E86]" />
                      Pilih Metode Pembayaran
                    </p>
                    <div className="space-y-2">
                      {PAYMENT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentMethod(opt.id)}
                          className={`w-full min-h-12 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                            paymentMethod === opt.id
                              ? "border-[#1B5E86] bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-[#1B5E86]"
                              : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {opt.label}
                            </span>
                            <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                              {opt.badge}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {opt.subtitle}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ringkasan Total */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Subtotal</span>
                      <span>{formatRupiah(cartTotals.subtotal)}</span>
                    </div>
                    {cartTotals.serviceAmount > 0 && (
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>Service ({cartTotals.serviceRate ?? 0}%)</span>
                        <span>{formatRupiah(cartTotals.serviceAmount)}</span>
                      </div>
                    )}
                    {cartTotals.taxAmount > 0 && (
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>Pajak ({cartTotals.taxRate ?? 0}%)</span>
                        <span>{formatRupiah(cartTotals.taxAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                      <span>Total Tagihan</span>
                      <span>{formatRupiah(cartTotals.total)}</span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={cart.length === 0}
                    onClick={handleSubmitDemoCheckout}
                    className="w-full min-h-12 bg-[#1B5E86] hover:bg-[#164d6e] text-white font-bold text-sm"
                  >
                    <Wallet className="mr-2 h-4 w-4" />
                    Buat Pesanan &amp; Lanjut Bayar Demo
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card className="border-2 border-[#1B5E86]/40 shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge className="mb-1.5 bg-sky-100 text-[#1B5E86] hover:bg-sky-100">
                        {activeOrder.orderNo} &bull;{" "}
                        {activeOrder.orderType === "dine_in"
                          ? "Meja Demo 01"
                          : "Takeaway"}
                      </Badge>
                      <CardTitle className="text-base font-extrabold">
                        {activeOrder.status === "pending"
                          ? "Menunggu Pembayaran Demo"
                          : activeOrder.status === "paid"
                            ? "Pembayaran Diterima — Masuk Dapur"
                            : activeOrder.status === "ready"
                              ? "Pesanan Siap Saji (READY)"
                              : "Pesanan Selesai Diantar (SERVED)"}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        a.n. {activeOrder.customerName} &bull;{" "}
                        {activeOrder.createdAtText}
                      </CardDescription>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleResetDemo}
                      className="min-h-10 text-xs"
                    >
                      <RefreshCw className="mr-1 h-3.5 w-3.5" />
                      Ulangi
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Stepper Status Alur Order */}
                  <div className="grid grid-cols-4 gap-1.5 text-center text-[10px] font-bold">
                    {[
                      { key: "pending", label: "Menunggu", icon: Clock },
                      { key: "paid", label: "Lunas", icon: CheckCircle2 },
                      { key: "ready", label: "Siap Saji", icon: ChefHat },
                      { key: "served", label: "Selesai", icon: Receipt },
                    ].map((step) => {
                      const orderSteps: DemoOrderLifecycle[] = [
                        "pending",
                        "paid",
                        "ready",
                        "served",
                      ];
                      const activeIdx = orderSteps.indexOf(activeOrder.status);
                      const stepIdx = orderSteps.indexOf(
                        step.key as DemoOrderLifecycle
                      );
                      const reached = stepIdx <= activeIdx;
                      const StepIcon = step.icon;
                      return (
                        <div
                          key={step.key}
                          className={`rounded-xl border p-2 flex flex-col items-center gap-1 ${
                            reached
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900"
                          }`}
                        >
                          <StepIcon className="h-3.5 w-3.5" />
                          <span>{step.label}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Instruksi Bayar saat PENDING */}
                  {activeOrder.status === "pending" && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3 text-center">
                      <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 shadow-2xs">
                        <QrCode className="h-8 w-8 text-[#1B5E86]" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                          Kode / Referensi Pembayaran Demo:
                        </p>
                        <p className="font-mono text-sm font-black tracking-wider text-slate-900 dark:text-slate-100">
                          {activeOrder.paymentCode}
                        </p>
                        <p className="text-lg font-extrabold text-[#1B5E86] dark:text-sky-300 tabular-nums">
                          {formatRupiah(activeOrder.totals.total)}
                        </p>
                      </div>

                      <Button
                        type="button"
                        onClick={() =>
                          setActiveOrder((prev) =>
                            prev ? { ...prev, status: "paid" } : prev
                          )
                        }
                        className="w-full min-h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" />
                        Simulasikan Pembayaran Berhasil (PAID)
                      </Button>
                    </div>
                  )}

                  {activeOrder.status === "paid" && (
                    <Button
                      type="button"
                      onClick={() =>
                        setActiveOrder((prev) =>
                          prev ? { ...prev, status: "ready" } : prev
                        )
                      }
                      className="w-full min-h-11 bg-[#1B5E86] hover:bg-[#164d6e] text-white font-bold text-xs"
                    >
                      <ChefHat className="mr-1.5 h-4 w-4" />
                      Simulasikan Dapur Menandai Siap Saji (READY)
                    </Button>
                  )}

                  {activeOrder.status === "ready" && (
                    <Button
                      type="button"
                      onClick={() =>
                        setActiveOrder((prev) =>
                          prev ? { ...prev, status: "served" } : prev
                        )
                      }
                      className="w-full min-h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                    >
                      <CheckCircle2 className="mr-1.5 h-4 w-4" />
                      Simulasikan Pesanan Diantar Selesai (SERVED)
                    </Button>
                  )}

                  {/* Pratinjau Struk Transaksi Demo */}
                  <div className="rounded-xl border border-dashed border-slate-400 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 font-mono text-xs space-y-2">
                    <div className="text-center border-b border-dashed border-slate-300 dark:border-slate-700 pb-2">
                      <p className="font-black uppercase">{data.outletName}</p>
                      <p className="text-[10px] text-slate-500">
                        STRUK DEMO TRANSAKSI ({activeOrder.status.toUpperCase()})
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {activeOrder.orderNo} &bull; {activeOrder.createdAtText}
                      </p>
                    </div>
                    <div className="space-y-1">
                      {activeOrder.items.map((item) => (
                        <div
                          key={item.key}
                          className="flex justify-between gap-2 text-[11px]"
                        >
                          <span>
                            {item.qty}x {item.product.name}
                            {item.temperature ? ` (${item.temperature})` : ""}
                          </span>
                          <span className="tabular-nums">
                            {formatRupiah(item.product.price * item.qty)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 flex justify-between font-black">
                      <span>TOTAL BAYAR</span>
                      <span className="tabular-nums">
                        {formatRupiah(activeOrder.totals.total)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Info APK Android POS Demo */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold">
                  <Smartphone className="h-4 w-4 text-[#1B5E86]" />
                  Aplikasi Android POS (f&amp;b1621 Mobile)
                </CardTitle>
                <CardDescription className="text-xs">
                  Aplikasi kasir &amp; operasional Android (`kmpl.fnb1621.pos`)
                  terhubung ke endpoint `https://1621fnb.com/api/mobile/*`. Untuk
                  pengujian oleh tim verifikasi, tersedia alur pemesanan web
                  langsung di halaman ini maupun file `.apk` dari build rilis.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      </div>
    </PublicProfileShell>
  );
}
