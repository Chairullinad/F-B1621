"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gift,
  Maximize2,
  Package,
  PlusCircle,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  UserRound,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  CashierPrinterToolbar,
  StationPrintDialog,
  useCashierPrintController,
  type AutoPrintDispatchResult,
  type FailedPrintStationInfo,
} from "@/components/cashier/station-print-dialog";
import type { AutoPrintTrigger } from "@/lib/print-preferences";
import type { OrderReceiptDetail } from "@/server/cashier";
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
import {
  calculateDiscountAmount,
  calculateOrderTotals,
  formatRupiah,
} from "@/lib/money";
import {
  DEFAULT_CUSTOMER_NAME_PREFIX,
  formatOrderDestinationLabel,
  isCustomerNameUnfilled,
  resolveDefaultCustomerNameInput,
  validateManualCustomerName,
} from "@/lib/order-display";
import { generateQrSvgString } from "@/lib/qrcode";
import { DEFAULT_FALLBACK_STATIC_QRIS } from "@/lib/qris";
import type {
  OrderItemAddonSnapshot,
  OrderType,
  PaymentMethod,
  ProductRow,
} from "@/lib/types/database";
import {
  appendItemsToOpenBillAction,
  createManualCashierOrderAction,
  createOpenBillOrderAction,
  type ManualOrderWorkspaceData,
} from "@/server/manual-order-and-transactions";
import { ProductAddonPickerModal } from "../shared/product-addon-picker-modal";

interface FailedPrintRecoveryMeta {
  receipt: OrderReceiptDetail;
  failedStations: FailedPrintStationInfo[];
  trigger: AutoPrintTrigger;
  onlyLatestKitchenBatch?: boolean;
}

function buildFailedPrintMeta(
  autoRes: AutoPrintDispatchResult
): FailedPrintRecoveryMeta | undefined {
  if (
    !autoRes.receipt ||
    !autoRes.trigger ||
    !autoRes.failedStations ||
    autoRes.failedStations.length === 0
  ) {
    return undefined;
  }
  return {
    receipt: autoRes.receipt,
    failedStations: autoRes.failedStations,
    trigger: autoRes.trigger,
    onlyLatestKitchenBatch: autoRes.onlyLatestKitchenBatch,
  };
}

interface ManualCartItem {
  cartItemId: string;
  productId: string;
  productName: string;
  unitPrice: number;
  qty: number;
  note: string;
  selectedOptionIds: string[];
  selectedAddons: OrderItemAddonSnapshot[];
}

export function ManualOrderPos({
  initialData,
}: {
  initialData: ManualOrderWorkspaceData;
}) {
  const router = useRouter();
  const activeOpenBill = initialData.activeOpenBill;
  const isAppendMode = Boolean(activeOpenBill);

  const [orderType, setOrderType] = useState<OrderType>(
    activeOpenBill?.orderType ?? "dine_in"
  );
  const [customerName, setCustomerName] = useState<string>(
    resolveDefaultCustomerNameInput(activeOpenBill?.customerName)
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [cart, setCart] = useState<ManualCartItem[]>([]);
  const [pickerProduct, setPickerProduct] = useState<ProductRow | null>(null);
  const [mobileSheetSnap, setMobileSheetSnap] = useState<
    "collapsed" | "half" | "full"
  >("collapsed");
  const [dragDeltaY, setDragDeltaY] = useState<number>(0);
  const sheetDragStartYRef = useRef<number | null>(null);
  const sheetDragActiveRef = useRef<boolean>(false);
  const [discountType, setDiscountType] = useState<
    "none" | "amount" | "percent"
  >("none");
  const [discountValueInput, setDiscountValueInput] = useState<string>("");
  const [discountReason, setDiscountReason] = useState<string>("");
  const [takeawayServiceInput, setTakeawayServiceInput] = useState<string>("");

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [splitCashInput, setSplitCashInput] = useState<string>("");
  const [splitQrisInput, setSplitQrisInput] = useState<string>("");
  const [isEntertainMode, setIsEntertainMode] = useState<boolean>(false);
  const [entertainReason, setEntertainReason] = useState<string>("");
  const [cashReceivedInput, setCashReceivedInput] = useState<string>("");
  const [showQrisModal, setShowQrisModal] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `manual-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );
  const [completedOrder, setCompletedOrder] = useState<{
    orderId: string;
    orderNo: string;
    message: string;
    isOpenBill?: boolean;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [paymentResultModal, setPaymentResultModal] = useState<{
    status: "success" | "error";
    title: string;
    message: string;
    orderId?: string;
    orderNo?: string;
    isOpenBill?: boolean;
    needsCustomerName?: boolean;
    pendingAction?: "submit_paid" | "create_open_bill";
    failedPrintMeta?: FailedPrintRecoveryMeta;
  } | null>(null);
  const [isRetryingFailedStations, setIsRetryingFailedStations] =
    useState(false);
  const [modalCustomerName, setModalCustomerName] = useState<string>(
    DEFAULT_CUSTOMER_NAME_PREFIX
  );
  const [modalNameError, setModalNameError] = useState<string | null>(null);
  const modalCustomerInputRef = useRef<HTMLInputElement | null>(null);
  const printController = useCashierPrintController(
    initialData.printerStations
  );
  const needsCustomerNameModal = Boolean(
    paymentResultModal?.needsCustomerName
  );

  useEffect(() => {
    if (!needsCustomerNameModal) return;
    const frame = window.requestAnimationFrame(() => {
      const el = modalCustomerInputRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [needsCustomerNameModal]);
  const [printDialogTarget, setPrintDialogTarget] = useState<{
    orderId: string;
    orderNo: string;
    isOpenBill: boolean;
  } | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialData.products.filter((p) => {
      if (selectedCategoryId !== "all" && p.category_id !== selectedCategoryId) {
        return false;
      }
      if (q && !p.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [initialData.products, selectedCategoryId, searchQuery]);

  const totalsPreview = useMemo(() => {
    const subtotal = cart.reduce((acc, i) => acc + i.unitPrice * i.qty, 0);
    const rawVal = Number(discountValueInput.replace(/[^\d.]/g, "")) || 0;
    let discountAmt = 0;
    try {
      discountAmt = calculateDiscountAmount(
        subtotal,
        discountType === "none"
          ? { type: "none" }
          : { type: discountType, value: rawVal }
      );
    } catch {
      discountAmt = 0;
    }

    const parsedTakeawayService =
      !isAppendMode && orderType === "takeaway"
        ? Number.parseInt(takeawayServiceInput.replace(/[^\d]/g, ""), 10) || 0
        : 0;

    return calculateOrderTotals({
      items: cart.map((i) => ({ unitPrice: i.unitPrice, qty: i.qty })),
      discount:
        discountAmt > 0
          ? { type: "amount", value: discountAmt }
          : { type: "none" },
      customServiceAmount:
        parsedTakeawayService > 0 ? parsedTakeawayService : undefined,
      config: initialData.outlet.taxConfig,
    });
  }, [
    cart,
    discountType,
    discountValueInput,
    isAppendMode,
    orderType,
    takeawayServiceInput,
    initialData.outlet.taxConfig,
  ]);

  const parsedTakeawayServiceAmount = useMemo(() => {
    if (isAppendMode || orderType !== "takeaway") return 0;
    return Number.parseInt(takeawayServiceInput.replace(/[^\d]/g, ""), 10) || 0;
  }, [isAppendMode, orderType, takeawayServiceInput]);

  const parsedCashReceived = useMemo(() => {
    const clean = cashReceivedInput.replace(/[^\d]/g, "");
    if (!clean) return totalsPreview.total;
    return Number(clean);
  }, [cashReceivedInput, totalsPreview.total]);

  const parsedSplitCash = useMemo(() => {
    const clean = splitCashInput.replace(/[^\d]/g, "");
    return clean ? Number(clean) : 0;
  }, [splitCashInput]);

  const parsedSplitQris = useMemo(() => {
    const clean = splitQrisInput.replace(/[^\d]/g, "");
    return clean ? Number(clean) : 0;
  }, [splitQrisInput]);

  const splitInvalid =
    paymentMethod === "split" &&
    (parsedSplitCash <= 0 ||
      parsedSplitQris <= 0 ||
      parsedSplitCash + parsedSplitQris !== totalsPreview.total ||
      parsedCashReceived < parsedSplitCash);

  const cashShortfall =
    paymentMethod === "cash"
      ? Math.max(0, totalsPreview.total - parsedCashReceived)
      : paymentMethod === "split"
        ? Math.max(0, parsedSplitCash - parsedCashReceived)
        : 0;
  const cashChange =
    paymentMethod === "cash"
      ? Math.max(0, parsedCashReceived - totalsPreview.total)
      : paymentMethod === "split"
        ? Math.max(0, parsedCashReceived - parsedSplitCash)
        : 0;

  const totalCartQty = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  function handleSheetPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    sheetDragStartYRef.current = e.clientY;
    sheetDragActiveRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Abaikan jika browser tidak mendukung pointer capture
    }
  }

  function handleSheetPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!sheetDragActiveRef.current || sheetDragStartYRef.current === null) {
      return;
    }
    const delta = e.clientY - sheetDragStartYRef.current;
    // Batasi geseran visual agar tetap nyaman di layar
    setDragDeltaY(Math.max(-220, Math.min(260, delta)));
  }

  function handleSheetPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!sheetDragActiveRef.current || sheetDragStartYRef.current === null) {
      return;
    }
    const delta = e.clientY - sheetDragStartYRef.current;
    sheetDragActiveRef.current = false;
    sheetDragStartYRef.current = null;
    setDragDeltaY(0);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Abaikan
    }

    if (delta <= -45) {
      // Geser ke atas -> perbesar pop-up rincian order
      setMobileSheetSnap((prev) => {
        if (prev === "collapsed") return "full";
        return "full";
      });
      return;
    }
    if (delta >= 45) {
      // Geser ke bawah -> tutup kembali ke bar keranjang
      setMobileSheetSnap((prev) => {
        if (prev === "full") return delta >= 120 ? "collapsed" : "half";
        return "collapsed";
      });
      return;
    }
  }

  const destinationLabel = useMemo(
    () =>
      activeOpenBill?.destinationLabel ??
      formatOrderDestinationLabel({
        orderType,
        customerName: isCustomerNameUnfilled(customerName)
          ? null
          : customerName.trim(),
        fallbackNoTable: "Atas Nama belum diisi",
      }),
    [activeOpenBill, orderType, customerName]
  );

  const qrisRenderData = useMemo(() => {
    const rawPayload = initialData.outlet.qrisRawPayload?.trim() ?? "";
    const isUploadedImage = rawPayload.startsWith("data:image/");

    let svg = "";
    if (!isUploadedImage) {
      const staticSource = rawPayload.startsWith("000201")
        ? rawPayload
        : DEFAULT_FALLBACK_STATIC_QRIS;
      try {
        svg = generateQrSvgString(staticSource, 2);
      } catch {
        svg = generateQrSvgString(DEFAULT_FALLBACK_STATIC_QRIS, 2);
      }
    }

    return {
      isUploadedImage,
      uploadedImageUrl: isUploadedImage ? rawPayload : null,
      svg,
      merchantName: initialData.outlet.qrisMerchantName || initialData.outlet.name,
      label: destinationLabel,
    };
  }, [
    initialData.outlet.qrisRawPayload,
    initialData.outlet.qrisMerchantName,
    initialData.outlet.name,
    destinationLabel,
  ]);

  function addConfiguredItem(params: {
    product: ProductRow;
    selectedOptionIds: string[];
    selectedAddons: OrderItemAddonSnapshot[];
    unitPrice: number;
    qty: number;
    note: string;
  }) {
    const canonicalAddonKey = [...params.selectedOptionIds].sort().join(",");
    const cleanNote = params.note.trim();
    const cartItemId = `${params.product.id}::${canonicalAddonKey}::${cleanNote}`;

    setCompletedOrder(null);
    setErrorMsg(null);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.cartItemId === cartItemId);
      if (idx >= 0) {
        const next = [...prev];
        const curr = next[idx];
        if (curr) {
          next[idx] = { ...curr, qty: Math.min(100, curr.qty + params.qty) };
        }
        return next;
      }
      return [
        ...prev,
        {
          cartItemId,
          productId: params.product.id,
          productName: params.product.name,
          unitPrice: params.unitPrice,
          qty: Math.min(100, params.qty),
          note: cleanNote,
          selectedOptionIds: [...params.selectedOptionIds].sort(),
          selectedAddons: params.selectedAddons,
        },
      ];
    });
  }

  function handleAddToCart(product: ManualOrderWorkspaceData["products"][number]) {
    if (!product.is_available) return;
    const assignedAddons = initialData.addonsByProduct[product.id] ?? [];
    if (assignedAddons.length > 0) {
      setPickerProduct(product);
      return;
    }
    addConfiguredItem({
      product,
      selectedOptionIds: [],
      selectedAddons: [],
      unitPrice: product.price,
      qty: 1,
      note: "",
    });
  }

  function handleChangeQty(index: number, delta: number) {
    setCart((prev) => {
      const next = [...prev];
      const curr = next[index];
      if (!curr) return prev;
      const newQty = curr.qty + delta;
      if (newQty <= 0) {
        next.splice(index, 1);
      } else {
        next[index] = { ...curr, qty: newQty };
      }
      return next;
    });
  }

  function resetOrderComposer() {
    setShowQrisModal(false);
    setCart([]);
    setCustomerName(DEFAULT_CUSTOMER_NAME_PREFIX);
    setDiscountType("none");
    setDiscountValueInput("");
    setDiscountReason("");
    setTakeawayServiceInput("");
    setIsEntertainMode(false);
    setEntertainReason("");
    setCashReceivedInput("");
    setSplitCashInput("");
    setSplitQrisInput("");
    setMobileSheetSnap("collapsed");
    setIdempotencyKey(
      `manual-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    );
  }

  function validateCustomerNameOrNotify(
    pendingAction: "submit_paid" | "create_open_bill",
    overrideCustomerName?: string
  ): string | null {
    const rawName =
      typeof overrideCustomerName === "string"
        ? overrideCustomerName
        : customerName;
    const check = validateManualCustomerName(rawName);
    if (!check.ok) {
      setErrorMsg(check.message);
      setModalCustomerName(check.prefill);
      setModalNameError(null);
      setPaymentResultModal({
        status: "error",
        title: "Atas Nama Wajib Diisi",
        message: check.message,
        needsCustomerName: true,
        pendingAction,
      });
      return null;
    }
    return check.value;
  }

  function buildOrderPayloadItems() {
    return cart.map((i) => ({
      productId: i.productId,
      qty: i.qty,
      note: i.note.trim() || null,
      addonOptionIds: i.selectedOptionIds,
    }));
  }

  function handleSubmitModalCustomerName(e: React.FormEvent) {
    e.preventDefault();
    const check = validateManualCustomerName(modalCustomerName);
    if (!check.ok) {
      setModalNameError(check.message);
      return;
    }
    const action = paymentResultModal?.pendingAction;
    setCustomerName(check.value);
    setErrorMsg(null);
    setModalNameError(null);
    setPaymentResultModal(null);

    if (action === "create_open_bill") {
      void executeCreateOpenBill(check.value);
    } else {
      void executeSubmitOrder(check.value);
    }
  }

  async function handleSubmitOrder() {
    await executeSubmitOrder();
  }

  async function executeSubmitOrder(overrideCustomerName?: string) {
    if (cart.length === 0) return;
    const cleanCustomerName = validateCustomerNameOrNotify(
      "submit_paid",
      overrideCustomerName
    );
    if (!cleanCustomerName) return;

    if (isEntertainMode && entertainReason.trim().length < 3) {
      const msg =
        "Alasan / penerima Entertain wajib diisi (minimal 3 karakter).";
      setErrorMsg(msg);
      setPaymentResultModal({
        status: "error",
        title: "Alasan Entertain Wajib Diisi",
        message: msg,
      });
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const rawDiscountVal =
        Number(discountValueInput.replace(/[^\d.]/g, "")) || 0;
      const res = await createManualCashierOrderAction({
        orderType,
        customerName: cleanCustomerName,
        tableId: null,
        items: buildOrderPayloadItems(),
        discountType,
        discountValue: rawDiscountVal,
        discountReason,
        takeawayServiceAmount: parsedTakeawayServiceAmount,
        paymentMethod,
        amountReceived: isEntertainMode
          ? 0
          : paymentMethod === "qris"
            ? totalsPreview.total
            : parsedCashReceived,
        splitCashAmount: paymentMethod === "split" ? parsedSplitCash : undefined,
        splitQrisAmount: paymentMethod === "split" ? parsedSplitQris : undefined,
        idempotencyKey,
        isEntertain: isEntertainMode,
        entertainReason: isEntertainMode ? entertainReason.trim() : "",
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        setPaymentResultModal({
          status: "error",
          title: "Pembayaran Gagal",
          message: res.message,
        });
        return;
      }

      let autoPrintNote = "";
      let autoPrintFailed = false;
      let failedPrintMeta: FailedPrintRecoveryMeta | undefined;
      if (res.orderId) {
        const autoRes = await printController.dispatchAutoPrint({
          orderId: res.orderId,
          trigger: "paid",
          receipt: res.receiptDetail,
        });
        if (autoRes.attempted && !autoRes.ok) {
          autoPrintFailed = true;
          autoPrintNote = autoRes.summaryText ? ` • ${autoRes.summaryText}` : "";
          failedPrintMeta = buildFailedPrintMeta(autoRes);
        }
      }

      const fullMessage = `${res.message}${autoPrintNote}`;
      resetOrderComposer();
      if (autoPrintFailed) {
        setCompletedOrder({
          orderId: res.orderId ?? "",
          orderNo: res.orderNo ?? "",
          message: fullMessage,
          isOpenBill: false,
        });
        setPaymentResultModal({
          status: "success",
          title: "Pembayaran Berhasil",
          message: fullMessage,
          orderId: res.orderId ?? "",
          orderNo: res.orderNo ?? "",
          isOpenBill: false,
          failedPrintMeta,
        });
        router.refresh();
        return;
      }

      router.push("/kasir?tab=history");
    } catch (err) {
      const fallbackMessage =
        err instanceof Error && err.message
          ? err.message
          : "Terjadi kesalahan jaringan saat memproses pembayaran.";
      setErrorMsg(fallbackMessage);
      setPaymentResultModal({
        status: "error",
        title: "Pembayaran Gagal",
        message: fallbackMessage,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateOpenBill() {
    await executeCreateOpenBill();
  }

  async function executeCreateOpenBill(overrideCustomerName?: string) {
    if (cart.length === 0) return;
    const cleanCustomerName = validateCustomerNameOrNotify(
      "create_open_bill",
      overrideCustomerName
    );
    if (!cleanCustomerName) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const rawDiscountVal =
        Number(discountValueInput.replace(/[^\d.]/g, "")) || 0;
      const res = await createOpenBillOrderAction({
        orderType,
        customerName: cleanCustomerName,
        tableId: null,
        items: buildOrderPayloadItems(),
        discountType,
        discountValue: rawDiscountVal,
        discountReason,
        takeawayServiceAmount: parsedTakeawayServiceAmount,
        idempotencyKey,
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        setPaymentResultModal({
          status: "error",
          title: "Gagal Membuat Open Bill",
          message: res.message,
        });
        return;
      }

      const createdOrderId = res.orderId ?? "";
      const createdOrderNo = res.orderNo ?? "";
      setCompletedOrder({
        orderId: createdOrderId,
        orderNo: createdOrderNo,
        message: res.message,
        isOpenBill: true,
      });
      setPaymentResultModal({
        status: "success",
        title: "Open Bill Berhasil Dibuat",
        message: res.message,
        orderId: createdOrderId,
        orderNo: createdOrderNo,
        isOpenBill: true,
      });
      resetOrderComposer();

      if (createdOrderId) {
        void printController
          .dispatchAutoPrint({
            orderId: createdOrderId,
            trigger: "open_bill",
            onlyLatestKitchenBatch: true,
            receipt: res.receiptDetail,
          })
          .then((autoRes) => {
            const nextFailedMeta = buildFailedPrintMeta(autoRes);
            if (!autoRes.summaryText && !nextFailedMeta) return;
            const updatedMsg = autoRes.summaryText
              ? `${res.message} • ${autoRes.summaryText}`
              : res.message;
            setCompletedOrder((prev) =>
              prev && prev.orderId === createdOrderId
                ? { ...prev, message: updatedMsg }
                : prev
            );
            setPaymentResultModal((prev) =>
              prev &&
              prev.status === "success" &&
              prev.orderId === createdOrderId
                ? {
                    ...prev,
                    message: updatedMsg,
                    failedPrintMeta: nextFailedMeta,
                  }
                : prev
            );
          })
          .finally(() => {
            router.refresh();
          });
      } else {
        router.refresh();
      }
    } catch (err) {
      const fallbackMessage =
        err instanceof Error && err.message
          ? err.message
          : "Terjadi kesalahan jaringan saat membuat Open Bill.";
      setErrorMsg(fallbackMessage);
      setPaymentResultModal({
        status: "error",
        title: "Gagal Membuat Open Bill",
        message: fallbackMessage,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAppendToOpenBill() {
    if (!activeOpenBill || cart.length === 0) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await appendItemsToOpenBillAction({
        orderId: activeOpenBill.orderId,
        expectedVersion: activeOpenBill.version,
        items: buildOrderPayloadItems(),
      });

      if (!res.ok) {
        setErrorMsg(res.message);
        setPaymentResultModal({
          status: "error",
          title: "Gagal Menambah Pesanan",
          message: res.message,
        });
        return;
      }

      const autoRes = await printController.dispatchAutoPrint({
        orderId: activeOpenBill.orderId,
        trigger: "open_bill",
        onlyLatestKitchenBatch: true,
        receipt: res.receiptDetail,
      });

      setCart([]);
      if (autoRes.attempted && !autoRes.ok) {
        setPaymentResultModal({
          status: "success",
          title: "Tambahan Open Bill Terkirim ke Dapur",
          message: `${res.message} • ${autoRes.summaryText}`,
          orderId: activeOpenBill.orderId,
          orderNo: activeOpenBill.orderNo,
          isOpenBill: true,
          failedPrintMeta: buildFailedPrintMeta(autoRes),
        });
        router.refresh();
        return;
      }

      router.push(`/kasir?orderId=${encodeURIComponent(activeOpenBill.orderId)}`);
    } catch (err) {
      const fallbackMessage =
        err instanceof Error && err.message
          ? err.message
          : "Terjadi kesalahan jaringan saat menambah pesanan Open Bill.";
      setErrorMsg(fallbackMessage);
      setPaymentResultModal({
        status: "error",
        title: "Gagal Menambah Pesanan",
        message: fallbackMessage,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 pb-24 lg:pb-0">
      {!initialData.outlet.isShiftOpen && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/50 p-4 text-amber-950 dark:text-amber-100 shadow-xs">
          <div>
            <p className="font-extrabold text-sm">
              Shift Kasir Sedang Ditutup — Pesanan Baru Dinonaktifkan
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200">
              Untuk mengaktifkan order manual &amp; pesanan QR meja kembali, silakan input dan simpan Kas Awal terlebih dahulu di Closing Shift.
            </p>
          </div>
          <Link
            href="/closing-shift/kas"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-amber-600 hover:bg-amber-700 px-4 text-xs font-extrabold text-white shrink-0"
          >
            Buka Kas Awal Shift
          </Link>
        </div>
      )}

      {/* Banner Sukses Pembuatan Order Manual / Open Bill */}
      {completedOrder && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-emerald-500 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-emerald-950 dark:text-emerald-200 shadow-sm">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-extrabold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              {completedOrder.message}
            </p>
            <p className="text-xs text-emerald-800 dark:text-emerald-300">
              {completedOrder.isOpenBill
                ? "Open Bill tampil di Layar Kasir (kartu hijau) dan pesanan sudah dikirim ke Layar Dapur."
                : "Pesanan sudah masuk ke Layar Dapur secara real-time."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {completedOrder.isOpenBill && completedOrder.orderId && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPrintDialogTarget({
                      orderId: completedOrder.orderId,
                      orderNo: completedOrder.orderNo,
                      isOpenBill: true,
                    })
                  }
                  className="border-emerald-400 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                >
                  <Printer className="mr-1.5 h-4 w-4" />
                  Cetak Tiket Station
                </Button>
                <Link href={`/kasir?orderId=${encodeURIComponent(completedOrder.orderId)}`}>
                  <Button type="button" size="sm" variant="secondary">
                    Lihat Open Bill di Kasir (#{completedOrder.orderNo})
                  </Button>
                </Link>
              </>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCompletedOrder(null)}
            >
              Tutup
            </Button>
          </div>
        </div>
      )}

      <CashierPrinterToolbar
        printerStations={initialData.printerStations}
        prefs={printController.prefs}
        updatePrefs={printController.updatePrefs}
        stationBtStates={printController.stationBtStates}
        defaultBtState={printController.defaultBtState}
        isAutoPrinting={printController.isAutoPrinting}
        onReconnectAll={printController.reconnectAll}
      />

      {isAppendMode && activeOpenBill && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-emerald-600 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 p-4 text-emerald-950 dark:text-emerald-100 shadow-sm">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-emerald-700 text-white">OPEN BILL AKTIF</Badge>
              <span className="font-mono text-sm font-extrabold">
                #{activeOpenBill.orderNo}
              </span>
              <span className="text-sm font-bold">
                • {activeOpenBill.destinationLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
              Pilih menu tambahan di bawah. Item tambahan akan digabung ke bill ini dan langsung dikirim ke Layar Dapur.
            </p>
          </div>
          <Link href={`/kasir?orderId=${encodeURIComponent(activeOpenBill.orderId)}`}>
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Kembali ke Open Bill
            </Button>
          </Link>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-900 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Kolom Kiri: Pilihan Tipe/Atas Nama & Katalog Produk */}
        <div className="space-y-4 pb-24 lg:col-span-7 lg:pb-0">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>
                    {isAppendMode && activeOpenBill
                      ? `Tambah Pesanan — Open Bill #${activeOpenBill.orderNo}`
                      : "Buat Order Manual di Kasir"}
                  </CardTitle>
                  <CardDescription>
                    {isAppendMode
                      ? "Klik produk di bawah untuk menambah pesanan ke Open Bill ini."
                      : "Pilih tipe pesanan, isi Atas Nama pelanggan, lalu klik produk untuk memasukkan ke keranjang."}
                  </CardDescription>
                </div>
                <Link
                  href={
                    activeOpenBill
                      ? `/kasir?orderId=${encodeURIComponent(activeOpenBill.orderId)}`
                      : "/kasir"
                  }
                >
                  <Button type="button" variant="outline" size="sm">
                    <ArrowLeft className="mr-1.5 h-4 w-4" />
                    Kembali ke Antrean Kasir
                  </Button>
                </Link>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Pilihan Dine-in vs Takeaway & Input Atas Nama (Tanpa Default No. Meja) */}
              {!isAppendMode && (
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className="min-h-11 flex-1 sm:flex-initial"
                      variant={orderType === "dine_in" ? "default" : "outline"}
                      onClick={() => setOrderType("dine_in")}
                    >
                      <UtensilsCrossed className="mr-1.5 h-4 w-4" />
                      Makan di Tempat
                    </Button>
                    <Button
                      type="button"
                      className="min-h-11 flex-1 sm:flex-initial"
                      variant={orderType === "takeaway" ? "default" : "outline"}
                      onClick={() => setOrderType("takeaway")}
                    >
                      <Package className="mr-1.5 h-4 w-4" />
                      Takeaway
                    </Button>
                  </div>

                  <div className="min-w-[200px] flex-1">
                    <Input
                      type="text"
                      aria-label="Atas Nama Pelanggan"
                      placeholder="Atas Nama pelanggan (wajib, cth: Kak Budi)..."
                      value={customerName}
                      maxLength={80}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      className="h-11 font-semibold"
                    />
                  </div>
                </div>
              )}

              {/* Filter Kategori & Pencarian Menu */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 dark:border-slate-800 pt-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      selectedCategoryId === "all" ? "default" : "outline"
                    }
                    onClick={() => setSelectedCategoryId("all")}
                  >
                    Semua Menu
                  </Button>
                  {initialData.categories.map((cat) => (
                    <Button
                      key={cat.id}
                      type="button"
                      size="sm"
                      variant={
                        selectedCategoryId === cat.id ? "default" : "outline"
                      }
                      onClick={() => setSelectedCategoryId(cat.id)}
                    >
                      {cat.name}
                    </Button>
                  ))}
                </div>
                <Input
                  type="search"
                  placeholder="Cari nama menu..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full sm:w-56"
                />
              </div>

              {/* Grid Produk */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {filteredProducts.map((product) => {
                  const totalQtyInCart = cart
                    .filter((i) => i.productId === product.id)
                    .reduce((sum, i) => sum + i.qty, 0);
                  const hasAddons =
                    (initialData.addonsByProduct[product.id]?.length ?? 0) > 0;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={!product.is_available}
                      onClick={() => handleAddToCart(product)}
                      className={`flex min-h-24 flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                        !product.is_available
                          ? "cursor-not-allowed border-zinc-200 bg-zinc-100 opacity-60 dark:border-slate-800 dark:bg-slate-800/50"
                          : totalQtyInCart > 0
                            ? "border-2 border-blue-600 bg-blue-50/50 shadow-xs dark:border-sky-500 dark:bg-sky-950/40"
                            : "border-slate-200 bg-white hover:border-slate-400 hover:shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {product.image_url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={product.image_url}
                            alt={product.name}
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white object-cover shadow-2xs"
                          />
                        ) : (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shadow-2xs">
                            <UtensilsCrossed className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-1">
                            <span className="text-sm font-bold leading-tight text-slate-900 dark:text-slate-100">
                              {product.name}
                            </span>
                            {totalQtyInCart > 0 && (
                              <Badge variant="default" className="shrink-0 text-2xs">
                                {totalQtyInCart}x
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-blue-700 dark:text-sky-400">
                          {formatRupiah(product.price)}
                        </span>
                        {!product.is_available ? (
                          <Badge variant="outline" className="text-2xs">
                            HABIS
                          </Badge>
                        ) : hasAddons ? (
                          <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-950/60 dark:text-sky-300">
                            + Add-on
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Backdrop saat pop-up Keranjang & Rincian Order terbuka di tablet/HP */}
        {mobileSheetSnap !== "collapsed" && (
          <div
            className="fixed inset-0 z-20 bg-slate-950/45 backdrop-blur-[1px] lg:hidden"
            onClick={() => setMobileSheetSnap("collapsed")}
          />
        )}

        {/* Kolom Kanan (Desktop) / Bar Keranjang Stay di Bawah & Pop-up Rincian (Tablet Potrait & HP) */}
        <div
          style={
            dragDeltaY !== 0
              ? { transform: `translateY(${dragDeltaY}px)` }
              : undefined
          }
          className={`fixed bottom-0 left-0 right-0 z-30 flex flex-col rounded-t-2xl border-t-2 border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_-10px_35px_rgba(15,23,42,0.18)] lg:static lg:z-auto lg:col-span-5 lg:block lg:h-auto lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto ${
            dragDeltaY === 0 ? "transition-all duration-200" : ""
          } ${
            mobileSheetSnap === "full"
              ? "h-[84vh]"
              : mobileSheetSnap === "half"
                ? "h-[58vh]"
                : "h-[80px]"
          }`}
        >
          {/* Bar Keranjang (Stay di Bawah) & Handle Swipe khusus Tablet/HP */}
          <div
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerUp}
            onPointerCancel={handleSheetPointerUp}
            className="flex shrink-0 flex-col gap-1.5 border-b border-slate-100 dark:border-slate-800 px-3.5 pt-2 pb-2.5 touch-none select-none cursor-grab active:cursor-grabbing lg:hidden"
          >
            <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300 dark:bg-slate-600" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E88E5] text-white shadow-2xs">
                  <ShoppingBag className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    {isAppendMode && activeOpenBill
                      ? `Open Bill #${activeOpenBill.orderNo}`
                      : "Keranjang Pesanan"}{" "}
                    ({totalCartQty} item)
                  </p>
                  <p className="text-xs font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatRupiah(totalsPreview.total)}
                    <span className="ml-1.5 text-[10px] font-medium text-slate-400">
                      {mobileSheetSnap === "collapsed"
                        ? "• Stay di bawah, tekan tombol saat selesai"
                        : "• Rincian terbuka"}
                    </span>
                  </p>
                </div>
              </div>

              <div
                className="flex shrink-0 items-center gap-1"
                onPointerDown={(e) => e.stopPropagation()}
              >
                {mobileSheetSnap === "collapsed" ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setMobileSheetSnap("full")}
                    className="min-h-11 bg-[#1E88E5] text-white hover:bg-[#1976D2] font-bold px-3.5 shadow-xs"
                  >
                    <ChevronUp className="mr-1 h-4 w-4" />
                    {totalCartQty > 0
                      ? `Lihat Keranjang (${totalCartQty})`
                      : "Buka Keranjang"}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setMobileSheetSnap((prev) =>
                          prev === "full" ? "half" : "full"
                        )
                      }
                      aria-label={
                        mobileSheetSnap === "full"
                          ? "Perkecil pop-up rincian order"
                          : "Perbesar pop-up rincian order"
                      }
                      className="min-h-10 px-2.5"
                    >
                      {mobileSheetSnap === "full" ? (
                        <>
                          <ChevronDown className="mr-1 h-4 w-4" />
                          Setengah
                        </>
                      ) : (
                        <>
                          <ChevronUp className="mr-1 h-4 w-4" />
                          Penuh
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setMobileSheetSnap("collapsed")}
                      aria-label="Tutup sementara pop-up rincian order"
                      className="min-h-10 min-w-10 px-2 text-slate-500"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div
            className={`${
              mobileSheetSnap === "collapsed" ? "hidden lg:block" : "flex-1 overflow-y-auto"
            } lg:overflow-visible`}
          >
          <Card className="border-0 shadow-none lg:border lg:shadow-xs">
            <CardHeader className="border-b border-zinc-100 dark:border-slate-800 pb-3">
              <CardTitle className="text-lg">
                {isAppendMode && activeOpenBill
                  ? `Tambah ke Open Bill #${activeOpenBill.orderNo}`
                  : "Rincian Order & Pembayaran"}
              </CardTitle>
              <CardDescription>
                {orderType === "takeaway" ? "Tipe: Takeaway" : "Tipe: Makan di Tempat"} •{" "}
                {destinationLabel}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              {isAppendMode && activeOpenBill && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 text-xs">
                  <div className="mb-1.5 flex items-center justify-between font-bold text-emerald-900 dark:text-emerald-200">
                    <span>
                      Pesanan Sebelumnya ({activeOpenBill.existingItems.length} item)
                    </span>
                    <span>{formatRupiah(activeOpenBill.total)}</span>
                  </div>
                  <div className="max-h-32 space-y-1 overflow-y-auto text-emerald-950/90 dark:text-emerald-200/90">
                    {activeOpenBill.existingItems.map((it) => (
                      <div key={it.id} className="flex justify-between gap-2">
                        <span className="truncate">
                          {it.qty}x {it.productName}
                        </span>
                        <span className="shrink-0 font-semibold">
                          {formatRupiah(it.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {cart.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 dark:border-slate-700 py-10 text-center text-sm text-zinc-500 dark:text-slate-400">
                  Keranjang masih kosong. Klik menu di sebelah kiri untuk
                  menambahkan pesanan.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-slate-800 rounded-xl border border-zinc-200 dark:border-slate-800">
                  {cart.map((item, idx) => (
                    <div key={item.cartItemId} className="space-y-2 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-zinc-900 dark:text-slate-100">
                            {item.productName}
                          </p>
                          {item.selectedAddons.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {item.selectedAddons.map((addon) => (
                                <span
                                  key={addon.optionId}
                                  className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-sky-950/50 dark:text-sky-300"
                                >
                                  {addon.optionName}
                                  {addon.priceDelta > 0
                                    ? ` (+${formatRupiah(addon.priceDelta)})`
                                    : ""}
                                </span>
                              ))}
                            </div>
                          )}
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-slate-400">
                            {formatRupiah(item.unitPrice)} x {item.qty} ={" "}
                            <strong>
                              {formatRupiah(item.unitPrice * item.qty)}
                            </strong>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleChangeQty(idx, -1)}
                          >
                            -
                          </Button>
                          <span className="w-7 text-center text-sm font-bold">
                            {item.qty}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleChangeQty(idx, 1)}
                          >
                            +
                          </Button>
                        </div>
                      </div>
                      <Input
                        type="text"
                        placeholder="Catatan item (opsional)..."
                        value={item.note}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCart((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, note: val } : row
                            )
                          );
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {isAppendMode && activeOpenBill ? (
                <div className="space-y-3">
                  <div className="space-y-1.5 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-sm">
                    <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                      <span>Tagihan Sebelumnya</span>
                      <span>{formatRupiah(activeOpenBill.total)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold">
                      <span>Subtotal Tambahan Baru</span>
                      <span>+ {formatRupiah(totalsPreview.subtotal)}</span>
                    </div>
                    <div className="flex justify-between border-t border-zinc-200 dark:border-slate-800 pt-2 text-base font-extrabold text-zinc-900 dark:text-slate-100">
                      <span>Perkiraan Total Tagihan</span>
                      <span>
                        {formatRupiah(
                          activeOpenBill.total + totalsPreview.subtotal
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-slate-400">
                      Pajak/service charge dan diskon bill dihitung otomatis di server saat disimpan.
                    </p>
                  </div>

                  <Button
                    type="button"
                    disabled={isSubmitting || cart.length === 0}
                    onClick={handleAppendToOpenBill}
                    className="min-h-12 w-full bg-emerald-700 text-base font-bold text-white hover:bg-emerald-800"
                  >
                    <PlusCircle className="mr-2 h-5 w-5" />
                    {isSubmitting
                      ? "Menambahkan ke Open Bill..."
                      : `Tambahkan ke Open Bill & Kirim ke Dapur (${formatRupiah(totalsPreview.subtotal)})`}
                  </Button>
                </div>
              ) : (
                <>
              {/* Pengaturan Diskon (Opsional) */}
              <div className="rounded-xl border border-zinc-200 dark:border-slate-800 bg-zinc-50/60 dark:bg-slate-800/50 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-slate-300">
                    Diskon Order
                  </span>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={discountType === "none" ? "default" : "outline"}
                      onClick={() => {
                        setDiscountType("none");
                        setDiscountValueInput("");
                      }}
                    >
                      Tanpa Diskon
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        discountType === "amount" ? "default" : "outline"
                      }
                      onClick={() => setDiscountType("amount")}
                    >
                      Rp
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        discountType === "percent" ? "default" : "outline"
                      }
                      onClick={() => setDiscountType("percent")}
                    >
                      %
                    </Button>
                  </div>
                </div>

                {discountType !== "none" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      type="number"
                      min={0}
                      placeholder={
                        discountType === "amount" ? "Nominal Rp" : "Persen %"
                      }
                      value={discountValueInput}
                      onChange={(e) => setDiscountValueInput(e.target.value)}
                    />
                    <Input
                      type="text"
                      placeholder="Alasan diskon (wajib)..."
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {/* Biaya Pelayanan Khusus Takeaway (Nominal Rp, sebelum pajak) */}
              {!isAppendMode && orderType === "takeaway" && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/50 dark:bg-sky-950/25 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#1B5E86] dark:text-sky-300">
                      Biaya Pelayanan Takeaway (Rp)
                    </span>
                    {parsedTakeawayServiceAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => setTakeawayServiceInput("")}
                        className="min-h-8 rounded-lg border border-sky-200 dark:border-sky-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Reset Rp 0
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      step={500}
                      inputMode="numeric"
                      placeholder="Nominal Rp (opsional, contoh: 3000)"
                      value={takeawayServiceInput}
                      onChange={(e) => setTakeawayServiceInput(e.target.value)}
                      className="min-h-11 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Opsional — nominal tiap order Takeaway bisa berbeda dan
                    dihitung sebelum pajak.
                  </p>
                </div>
              )}

              {/* Ringkasan Angka */}
              <div className="space-y-1.5 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-sm">
                <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                  <span>Subtotal</span>
                  <span>{formatRupiah(totalsPreview.subtotal)}</span>
                </div>
                {totalsPreview.discount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Diskon</span>
                    <span>- {formatRupiah(totalsPreview.discount)}</span>
                  </div>
                )}
                {totalsPreview.serviceAmount > 0 && (
                  <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                    <span>
                      {totalsPreview.serviceRate !== null
                        ? `Service Charge (${totalsPreview.serviceRate}%)`
                        : "Biaya Pelayanan Takeaway"}
                    </span>
                    <span>{formatRupiah(totalsPreview.serviceAmount)}</span>
                  </div>
                )}
                {totalsPreview.taxAmount > 0 && (
                  <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                    <span>
                      Pajak Restoran ({totalsPreview.taxRate ?? 0}%
                      {totalsPreview.priceIncludesTax ? " • Termasuk" : ""})
                    </span>
                    <span>{formatRupiah(totalsPreview.taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-zinc-200 dark:border-slate-800 pt-2 text-base font-extrabold text-zinc-900 dark:text-slate-100">
                  <span>Total Bayar</span>
                  <span>{formatRupiah(totalsPreview.total)}</span>
                </div>
              </div>

              {/* Metode Pembayaran / Entertain */}
              <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Button
                    type="button"
                    className="min-h-[44px]"
                    variant={!isEntertainMode && paymentMethod === "cash" ? "default" : "outline"}
                    onClick={() => {
                      setIsEntertainMode(false);
                      setPaymentMethod("cash");
                    }}
                  >
                    <Banknote className="mr-1.5 h-4 w-4" />
                    Tunai
                  </Button>
                  <Button
                    type="button"
                    className="min-h-[44px]"
                    variant={!isEntertainMode && paymentMethod === "qris" ? "default" : "outline"}
                    onClick={() => {
                      setIsEntertainMode(false);
                      setPaymentMethod("qris");
                    }}
                  >
                    <QrCode className="mr-1.5 h-4 w-4" />
                    QRIS
                  </Button>
                  <Button
                    type="button"
                    className="min-h-[44px]"
                    variant={!isEntertainMode && paymentMethod === "split" ? "default" : "outline"}
                    onClick={() => {
                      setIsEntertainMode(false);
                      const halfCash = Math.floor(totalsPreview.total / 2);
                      const remQris = totalsPreview.total - halfCash;
                      setSplitCashInput(String(halfCash));
                      setSplitQrisInput(String(remQris));
                      setCashReceivedInput(String(halfCash));
                      setPaymentMethod("split");
                    }}
                  >
                    Split
                  </Button>
                  <Button
                    type="button"
                    className={`min-h-[44px] ${
                      isEntertainMode
                        ? "bg-purple-700 text-white hover:bg-purple-800"
                        : "border-purple-300 text-purple-800 hover:bg-purple-50 dark:border-purple-700 dark:text-purple-300 dark:hover:bg-purple-950/50"
                    }`}
                    variant={isEntertainMode ? "default" : "outline"}
                    onClick={() => setIsEntertainMode(true)}
                  >
                    <Gift className="mr-1.5 h-4 w-4" />
                    Entertain
                  </Button>
                </div>

                {isEntertainMode && (
                  <div className="space-y-2.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 p-3 text-xs">
                    <p className="font-bold text-purple-950 dark:text-purple-200">
                      Mode Entertain (Menu Gratis / Komplimen)
                    </p>
                    <p className="text-[11px] text-purple-900/90 dark:text-purple-300">
                      Nominal bill tetap tercatat ({formatRupiah(totalsPreview.total)}), stok bahan baku (BOM) tetap terpotong, dan order langsung masuk Dapur tanpa menambah kas laci atau QRIS.
                    </p>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-purple-950 dark:text-purple-200">
                        Alasan / Penerima Entertain (Wajib)
                      </label>
                      <Input
                        type="text"
                        placeholder="Cth: Tamu Owner, Komplimen Influencer, Tester QC..."
                        value={entertainReason}
                        maxLength={240}
                        onChange={(e) => setEntertainReason(e.target.value)}
                        className="min-h-11 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                )}

                {!isEntertainMode && paymentMethod === "cash" && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setCashReceivedInput(String(totalsPreview.total))
                        }
                      >
                        Uang Pas
                      </Button>
                      {[50000, 100000, 150000, 200000].map((preset) => (
                        <Button
                          key={preset}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setCashReceivedInput(String(preset))}
                        >
                          {formatRupiah(preset)}
                        </Button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-slate-300">
                          Uang Diterima (Rp)
                        </label>
                        <Input
                          type="number"
                          min={0}
                          value={cashReceivedInput}
                          placeholder={String(totalsPreview.total)}
                          onChange={(e) => setCashReceivedInput(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col justify-center rounded-lg border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/70 px-3 py-1.5">
                        <span className="text-[11px] text-zinc-500 dark:text-slate-400">
                          {cashShortfall > 0 ? "Kurang" : "Kembalian"}
                        </span>
                        <span
                          className={`text-sm font-extrabold ${
                            cashShortfall > 0
                              ? "text-red-600 dark:text-red-400"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {cashShortfall > 0
                            ? `- ${formatRupiah(cashShortfall)}`
                            : formatRupiah(cashChange)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {!isEntertainMode && paymentMethod === "split" && (
                  <div className="space-y-2.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 p-3">
                    <p className="text-xs font-bold text-sky-900 dark:text-sky-200">
                      Split Pembayaran (Tunai + QRIS) — Total {formatRupiah(totalsPreview.total)}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-zinc-700 dark:text-slate-300">
                          Porsi Tunai (Rp)
                        </label>
                        <Input
                          type="number"
                          min={0}
                          value={splitCashInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Number(raw.replace(/[^\d]/g, "") || 0);
                            setSplitCashInput(raw);
                            setSplitQrisInput(
                              String(Math.max(0, totalsPreview.total - num))
                            );
                            setCashReceivedInput(raw);
                          }}
                          className="min-h-11 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-zinc-700 dark:text-slate-300">
                          Porsi QRIS (Rp)
                        </label>
                        <Input
                          type="number"
                          min={0}
                          value={splitQrisInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Number(raw.replace(/[^\d]/g, "") || 0);
                            const cashRem = Math.max(0, totalsPreview.total - num);
                            setSplitQrisInput(raw);
                            setSplitCashInput(String(cashRem));
                            setCashReceivedInput(String(cashRem));
                          }}
                          className="min-h-11 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-zinc-700 dark:text-slate-300">
                          Tunai Diterima
                        </label>
                        <Input
                          type="number"
                          min={0}
                          value={cashReceivedInput}
                          onChange={(e) => setCashReceivedInput(e.target.value)}
                          className="min-h-11 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          !splitInvalid
                            ? "font-bold text-emerald-700"
                            : "font-bold text-rose-600"
                        }
                      >
                        Total Split: {formatRupiah(parsedSplitCash + parsedSplitQris)} /{" "}
                        {formatRupiah(totalsPreview.total)}
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Kembalian: {formatRupiah(cashChange)}
                      </span>
                    </div>
                  </div>
                )}

                {!isEntertainMode && paymentMethod === "qris" && (
                  <div className="space-y-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 p-3 text-center">
                    <div className="space-y-0.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                        QRIS Manual &bull; {qrisRenderData.merchantName}
                      </p>
                      <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                        Nominal tercatat ke laporan &amp; kas QRIS sebesar{" "}
                        {formatRupiah(totalsPreview.total)}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Cocok untuk pembayaran via QRIS standee meja kasir atau EDC QRIS sebelum integrasi gateway otomatis aktif.
                      </p>
                    </div>

                    <div className="mx-auto flex w-fit items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
                      {qrisRenderData.isUploadedImage &&
                      qrisRenderData.uploadedImageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={qrisRenderData.uploadedImageUrl}
                          alt="QRIS Toko"
                          className="h-44 w-44 object-contain"
                        />
                      ) : (
                        <div
                          className="h-44 w-44"
                          dangerouslySetInnerHTML={{
                            __html: qrisRenderData.svg,
                          }}
                        />
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowQrisModal(true)}
                      className="w-full border-sky-300 bg-white font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-950/60"
                    >
                      <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
                      Tampilkan Popup QRIS Layar Penuh
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {isEntertainMode ? (
                  <Button
                    type="button"
                    disabled={
                      isSubmitting ||
                      cart.length === 0 ||
                      entertainReason.trim().length < 3
                    }
                    onClick={handleSubmitOrder}
                    className="min-h-12 w-full bg-purple-700 text-base font-bold text-white hover:bg-purple-800"
                  >
                    <Gift className="mr-2 h-5 w-5" />
                    {isSubmitting
                      ? "Memproses Entertain..."
                      : `Catat Entertain & Kirim ke Dapur (Nilai ${formatRupiah(totalsPreview.total)})`}
                  </Button>
                ) : paymentMethod === "split" ? (
                  <Button
                    type="button"
                    disabled={
                      isSubmitting ||
                      cart.length === 0 ||
                      splitInvalid ||
                      !initialData.outlet.isShiftOpen
                    }
                    onClick={handleSubmitOrder}
                    className="min-h-12 w-full bg-emerald-700 text-base font-bold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="mr-2 h-5 w-5" />
                    {isSubmitting
                      ? "Memproses Split..."
                      : `Terima Split & Buat Order (Tunai ${formatRupiah(parsedSplitCash)} + QRIS ${formatRupiah(parsedSplitQris)})`}
                  </Button>
                ) : paymentMethod === "qris" ? (
                  <>
                    <Button
                      type="button"
                      disabled={isSubmitting || cart.length === 0}
                      onClick={handleSubmitOrder}
                      className="min-h-12 w-full bg-emerald-700 text-base font-bold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="mr-2 h-5 w-5" />
                      {isSubmitting
                        ? "Memproses Order..."
                        : `Simpan Bayar QRIS Manual & Buat Order (${formatRupiah(totalsPreview.total)})`}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSubmitting || cart.length === 0}
                      onClick={() => setShowQrisModal(true)}
                      className="min-h-11 w-full border-sky-300 text-sm font-semibold text-sky-900 hover:bg-sky-50 dark:border-sky-700 dark:text-sky-300 dark:hover:bg-sky-950/60"
                    >
                      <QrCode className="mr-2 h-4 w-4" />
                      Tampilkan Popup QRIS untuk Pelanggan
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    disabled={
                      isSubmitting || cart.length === 0 || cashShortfall > 0
                    }
                    onClick={handleSubmitOrder}
                    className="min-h-12 w-full bg-emerald-700 text-base font-bold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="mr-2 h-5 w-5" />
                    {isSubmitting
                      ? "Memproses Order..."
                      : `Terima Pembayaran & Buat Order (${formatRupiah(totalsPreview.total)})`}
                  </Button>
                )}

                {/* Pilihan Open Bill di bawah tombol Terima Pembayaran */}
                <Button
                  type="button"
                  disabled={isSubmitting || cart.length === 0}
                  onClick={handleCreateOpenBill}
                  variant="outline"
                  className="min-h-12 w-full border-2 border-emerald-600 bg-emerald-50 text-base font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-950/80"
                >
                  <ReceiptText className="mr-2 h-5 w-5 shrink-0" />
                  {isSubmitting
                    ? "Menyimpan Open Bill..."
                    : `Open Bill — Bayar Nanti (${formatRupiah(totalsPreview.total)})`}
                </Button>
              </div>
                </>
              )}
            </CardContent>
          </Card>
          </div>
        </div>
      </div>

      {/* POPUP MODAL QRIS KASIR (ORDER MANUAL) */}
      {showQrisModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isSubmitting) setShowQrisModal(false);
          }}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <Badge className="mb-1 bg-[#1E88E5] text-white">
                  PEMBAYARAN QRIS KASIR
                </Badge>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {qrisRenderData.merchantName}
                </h3>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {qrisRenderData.label}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowQrisModal(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                aria-label="Tutup Popup QRIS"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="my-4 space-y-3 text-center">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 py-2.5 px-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Nominal Tagihan QRIS
                </p>
                <p className="text-2xl font-black text-emerald-950 dark:text-emerald-200">
                  {formatRupiah(totalsPreview.total)}
                </p>
              </div>

              <div className="mx-auto flex w-fit flex-col items-center justify-center rounded-2xl border-2 border-slate-900 bg-white p-4 shadow-sm">
                {qrisRenderData.isUploadedImage &&
                qrisRenderData.uploadedImageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrisRenderData.uploadedImageUrl}
                    alt="QRIS Toko"
                    className="h-64 w-64 object-contain"
                  />
                ) : (
                  <div
                    className="h-64 w-64"
                    dangerouslySetInnerHTML={{
                      __html: qrisRenderData.svg,
                    }}
                  />
                )}
              </div>

              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-3 text-center text-xs text-emerald-950 dark:text-emerald-200">
                <p className="font-bold text-emerald-800 dark:text-emerald-300">
                  Ketik / Pastikan Nominal Tagihan: {formatRupiah(totalsPreview.total)}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Arahkan pelanggan scan QRIS di atas dengan m-Banking / e-Wallet (BCA, Mandiri, BRI, BNI, GoPay, OVO, ShopeePay, Dana, dll) dan ketik nominal tagihan di atas.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div className="mb-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs font-medium text-red-900 dark:text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setShowQrisModal(false)}
                className="min-h-11 sm:w-1/3"
              >
                Kembali
              </Button>
              <Button
                type="button"
                disabled={isSubmitting || cart.length === 0}
                onClick={handleSubmitOrder}
                className="min-h-11 flex-1 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {isSubmitting
                  ? "Memproses..."
                  : "Pembayaran QRIS Sesuai — Selesaikan Order"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP HASIL PEMBAYARAN MANUAL (BERHASIL / GAGAL) */}
      {paymentResultModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => {
            if (paymentResultModal.status === "error") {
              setPaymentResultModal(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-payment-result-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              {paymentResultModal.status === "success" ? (
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
              ) : paymentResultModal.needsCustomerName ? (
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  <UserRound className="h-8 w-8" />
                </div>
              ) : (
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
                  <AlertCircle className="h-8 w-8" />
                </div>
              )}

              <h3
                id="manual-payment-result-title"
                className="text-xl font-extrabold text-slate-900 dark:text-slate-100"
              >
                {paymentResultModal.title}
              </h3>

              {paymentResultModal.status === "success" &&
                paymentResultModal.orderNo && (
                  <Badge className="mt-2 bg-emerald-700 text-white">
                    Order #{paymentResultModal.orderNo}
                  </Badge>
                )}

              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
                {paymentResultModal.message}
              </p>

              {paymentResultModal.status === "success" && (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {paymentResultModal.isOpenBill ? (
                    <>
                      Pilih <strong>Lihat di Antrean Kasir</strong> untuk melihat
                      card Open Bill (hijau), atau <strong>Kembali</strong>{" "}
                      untuk membuat order baru.
                    </>
                  ) : (
                    <>
                      Pilih <strong>Lanjut</strong> untuk masuk ke tab Riwayat
                      Order, atau <strong>Kembali</strong> untuk tetap di Order
                      Manual.
                    </>
                  )}
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-2">
              {paymentResultModal.status === "success" ? (
                <>
                  {paymentResultModal.failedPrintMeta &&
                    paymentResultModal.failedPrintMeta.failedStations.length >
                      0 && (
                      <Button
                        type="button"
                        disabled={isRetryingFailedStations}
                        onClick={async () => {
                          const meta = paymentResultModal.failedPrintMeta;
                          if (!meta) return;
                          setIsRetryingFailedStations(true);
                          try {
                            const retryRes =
                              await printController.retryFailedStations({
                                receipt: meta.receipt,
                                stationIds: meta.failedStations.map((s) => s.id),
                                trigger: meta.trigger,
                                onlyLatestKitchenBatch:
                                  meta.onlyLatestKitchenBatch,
                              });
                            setPaymentResultModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    message: retryRes.summaryText || prev.message,
                                    failedPrintMeta:
                                      buildFailedPrintMeta(retryRes),
                                  }
                                : null
                            );
                          } finally {
                            setIsRetryingFailedStations(false);
                          }
                        }}
                        className="min-h-11 w-full bg-amber-600 font-bold text-white hover:bg-amber-700"
                      >
                        <RefreshCw
                          className={`mr-1.5 h-4 w-4 ${isRetryingFailedStations ? "animate-spin" : ""}`}
                        />
                        {isRetryingFailedStations
                          ? "Menyambung & Mencetak Ulang..."
                          : `Cetak Ulang ${paymentResultModal.failedPrintMeta.failedStations
                              .map((s) => s.stationName)
                              .join(" + ")} Saja`}
                      </Button>
                    )}
                  {paymentResultModal.orderId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const ordId = paymentResultModal.orderId!;
                        const ordNo = paymentResultModal.orderNo ?? "Order";
                        const openBillFlag = Boolean(
                          paymentResultModal.isOpenBill
                        );
                        setPaymentResultModal(null);
                        setPrintDialogTarget({
                          orderId: ordId,
                          orderNo: ordNo,
                          isOpenBill: openBillFlag,
                        });
                      }}
                      className="min-h-11 w-full border-emerald-400 font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
                    >
                      <Printer className="mr-1.5 h-4 w-4" />
                      {paymentResultModal.isOpenBill
                        ? "Cetak Tiket Station (Bar/Checker/Dapur)"
                        : "Cetak Struk & Station Printer"}
                    </Button>
                  )}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setPaymentResultModal(null)}
                      className="min-h-11 flex-1 font-semibold"
                    >
                      Kembali
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        const targetUrl =
                          paymentResultModal.isOpenBill &&
                          paymentResultModal.orderId
                            ? `/kasir?orderId=${encodeURIComponent(paymentResultModal.orderId)}`
                            : "/kasir?tab=history";
                        setPaymentResultModal(null);
                        router.push(targetUrl);
                      }}
                      className="min-h-11 flex-1 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
                    >
                      {paymentResultModal.isOpenBill
                        ? "Lihat di Antrean Kasir"
                        : "Lanjut"}
                    </Button>
                  </div>
                </>
              ) : paymentResultModal.needsCustomerName ? (
                <form
                  onSubmit={handleSubmitModalCustomerName}
                  className="space-y-3"
                >
                  <div>
                    <Input
                      ref={modalCustomerInputRef}
                      type="text"
                      autoFocus
                      aria-label="Atas Nama Pelanggan (Pop-up)"
                      placeholder="Lengkapi nama pelanggan (cth: Kak Budi)..."
                      value={modalCustomerName}
                      maxLength={80}
                      onChange={(e) => {
                        setModalCustomerName(e.target.value);
                        if (modalNameError) setModalNameError(null);
                      }}
                      className="h-11 font-semibold"
                    />
                    {modalNameError && (
                      <p className="mt-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {modalNameError}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setPaymentResultModal(null);
                        setModalNameError(null);
                      }}
                      className="min-h-11 flex-1 font-semibold"
                    >
                      Tutup
                    </Button>
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="min-h-11 flex-[1.5] bg-emerald-700 font-bold text-white hover:bg-emerald-800"
                    >
                      {paymentResultModal.pendingAction === "create_open_bill"
                        ? "Simpan & Buat Open Bill"
                        : "Simpan & Buat Order"}
                    </Button>
                  </div>
                </form>
              ) : (
                <Button
                  type="button"
                  onClick={() => setPaymentResultModal(null)}
                  className="min-h-11 w-full bg-rose-600 font-bold text-white hover:bg-rose-700"
                >
                  Tutup & Perbaiki Pesanan
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <ProductAddonPickerModal
        product={pickerProduct}
        groups={
          pickerProduct
            ? (initialData.addonsByProduct[pickerProduct.id] ?? [])
            : []
        }
        onClose={() => setPickerProduct(null)}
        onConfirm={(payload) => {
          addConfiguredItem(payload);
          setPickerProduct(null);
        }}
      />

      <StationPrintDialog
        open={Boolean(printDialogTarget)}
        orderId={printDialogTarget?.orderId ?? null}
        orderNo={printDialogTarget?.orderNo ?? ""}
        isOpenBill={Boolean(printDialogTarget?.isOpenBill)}
        printerStations={initialData.printerStations}
        stationBtStates={printController.stationBtStates}
        onClose={() => setPrintDialogTarget(null)}
      />
    </div>
  );
}
