"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  Banknote,
  Bell,
  CalendarRange,
  CheckCircle2,
  Clock,
  Eye,
  Gift,
  Loader2,
  Maximize2,
  PlusCircle,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  CashierPrinterToolbar,
  StationPrintDialog,
  useCashierPrintController,
} from "@/components/cashier/station-print-dialog";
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
  formatDateTimeWIB,
  formatTimeWIB,
  getCashierHistoryPresetRange,
  type CashierHistoryPresetKey,
} from "@/lib/datetime";
import {
  isAudioContextUnlocked,
  playToneSequence,
  subscribeAudioUnlockState,
  unlockAudioContext,
} from "@/lib/audio";
import {
  collectInitialUnacknowledgedAlerts,
  collectNewIncomingOrderAlerts,
  mergeIncomingAlertQueue,
  type IncomingOrderAlertItem,
} from "@/lib/cashier-alerts";
import { formatRupiah } from "@/lib/money";
import {
  canReopenOrderToOpenBill,
  getOpenBillKitchenStatusLabel,
  mapSettledStatusToOpenBillKitchenStatus,
} from "@/lib/order-display";
import { generateQrSvgString } from "@/lib/qrcode";
import { DEFAULT_FALLBACK_STATIC_QRIS } from "@/lib/qris";
import {
  getOutletOrdersLiveTopic,
  ORDER_REALTIME_EVENT,
} from "@/lib/realtime-channels";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { OrderStatus, RefundReasonCategory } from "@/lib/types/database";
import {
  applyOrderDiscountAction,
  cancelOrderWithRefundAction,
  convertPendingOrderToOpenBillAction,
  markOrderAsEntertainAction,
  processOrderPaymentAction,
  rebillOrderAction,
  reopenPaidOrderToOpenBillAction,
  revisePendingOrderItemsAction,
  syncCashierWorkspaceAction,
  voidPaidOrderItemsAction,
  type CashierOrderCardView,
  type CashierWorkspaceData,
} from "@/server/cashier";

interface PresencePayload {
  userId: string;
  fullName: string;
  selectedOrderId: string | null;
  updatedAt: string;
}

interface DraftRevisionItem {
  productId: string;
  productName: string;
  unitPrice: number;
  qty: number;
  note: string;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "MENUNGGU BAYAR",
  paid: "DIBAYAR (MASUK KITCHEN)",
  ready: "SIAP ANTAR",
  served: "SELESAI DISAJIKAN",
  cancelled: "DIBATALKAN",
  expired: "KEDALUWARSA",
};

const STATUS_VARIANTS: Record<
  OrderStatus,
  "default" | "secondary" | "warning" | "success" | "destructive" | "outline"
> = {
  pending: "warning",
  paid: "default",
  ready: "success",
  served: "secondary",
  cancelled: "destructive",
  expired: "outline",
};

function playNotificationBeep(isQrisClaim: boolean) {
  if (isQrisClaim) {
    // 3 nada tegas untuk konfirmasi pembayaran QRIS: C5 -> E5 -> G5
    playToneSequence(
      [
        { freq: 523.25, delaySec: 0, durationSec: 0.16 },
        { freq: 659.25, delaySec: 0.14, durationSec: 0.16 },
        { freq: 783.99, delaySec: 0.28, durationSec: 0.28 },
      ],
      { type: "triangle", gain: 0.28, vibratePattern: [140, 80, 140] }
    );
  } else {
    // 2 nada beep-beep tajam untuk pesanan baru dari pelanggan: B5 -> E6
    playToneSequence(
      [
        { freq: 987.77, delaySec: 0, durationSec: 0.14 },
        { freq: 1318.51, delaySec: 0.18, durationSec: 0.22 },
      ],
      { type: "square", gain: 0.2, vibratePattern: [160, 90, 160] }
    );
  }
}

// Alarm terus-menerus (looping beep) sampai kasir klik "Terima Pesanan"
class ContinuousOrderAlarm {
  private intervalId: number | null = null;
  private isQris = false;

  start(isQris: boolean) {
    if (this.intervalId !== null) {
      if (this.isQris !== isQris) {
        this.restart(isQris);
      }
      return;
    }
    this.isQris = isQris;
    playNotificationBeep(this.isQris);
    this.intervalId = window.setInterval(() => {
      playNotificationBeep(this.isQris);
    }, 1350);
  }

  restart(isQris: boolean) {
    this.stop();
    this.start(isQris);
  }

  stop() {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  isPlaying() {
    return this.intervalId !== null;
  }
}

const orderAlarmService = new ContinuousOrderAlarm();

/**
 * Badge countdown terisolasi untuk order meja PENDING yang belum dijadikan Open Bill.
 * Menghilang otomatis saat order menjadi Open Bill (`expiresAtIso === null`).
 */
function CashierOrderExpiryBadge({
  expiresAtIso,
  compact = false,
}: {
  expiresAtIso: string | null;
  compact?: boolean;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!expiresAtIso) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        setNowMs(Date.now());
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [expiresAtIso]);

  if (!expiresAtIso) return null;

  const diffSec = Math.max(
    0,
    Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000)
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  const isUrgent = diffSec <= 180;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-mono font-bold tabular-nums ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      } ${
        isUrgent
          ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
          : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
      }`}
      title="Sisa waktu sebelum order meja kedaluwarsa otomatis (hilang jika dijadikan Open Bill)"
    >
      <Clock className="h-3 w-3 shrink-0" />
      <span>{diffSec <= 0 ? "00:00" : formatted}</span>
    </span>
  );
}

function readAckIdSet(storageKey: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeAckIdSet(
  storageKey: string,
  ids: ReadonlySet<string>,
  activePendingIds: ReadonlySet<string>
): void {
  if (typeof window === "undefined") return;
  try {
    const pruned = Array.from(ids).filter((id) => activePendingIds.has(id));
    window.sessionStorage.setItem(storageKey, JSON.stringify(pruned));
  } catch {
    // Abaikan kuota/pembatasan sessionStorage browser
  }
}

export function CashierWorkspace({
  initialData: propData,
  initialOrderId = null,
  initialCashierTab = "pending",
  isActiveTab = true,
  onSwitchToKasirTab,
  onPendingCountChange,
}: {
  initialData: CashierWorkspaceData;
  initialOrderId?: string | null;
  initialCashierTab?: "pending" | "history";
  isActiveTab?: boolean;
  onSwitchToKasirTab?: () => void;
  onPendingCountChange?: (count: number) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [initialData, setLiveData] = useState<CashierWorkspaceData>(propData);
  const historyFilterRef = useRef({
    startDate: propData.historyFilter.startDate,
    endDate: propData.historyFilter.endDate,
  });
  const [draftHistoryStart, setDraftHistoryStart] = useState(
    propData.historyFilter.startDate
  );
  const [draftHistoryEnd, setDraftHistoryEnd] = useState(
    propData.historyFilter.endDate
  );
  const [isFilteringHistory, setIsFilteringHistory] = useState(false);
  const onPendingCountChangeRef = useRef(onPendingCountChange);
  onPendingCountChangeRef.current = onPendingCountChange;
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [pullRefreshDistance, setPullRefreshDistance] = useState(0);
  const pullTouchStartYRef = useRef<number | null>(null);
  const pullTouchActiveRef = useRef(false);

  const handleManualSyncOrders = useCallback(
    async (source: "button" | "pull") => {
      if (isManualSyncing) return;
      setIsManualSyncing(true);
      try {
        const latest = await syncCashierWorkspaceAction({
          historyStartDate: historyFilterRef.current.startDate,
          historyEndDate: historyFilterRef.current.endDate,
        });
        setLiveData(latest);
        onPendingCountChangeRef.current?.(latest.pendingOrders.length);
        toast.success(
          source === "pull"
            ? `Pesanan diperbarui (${latest.pendingOrders.length} menunggu bayar). Bluetooth tetap terhubung.`
            : `Pesanan terbaru dimuat (${latest.pendingOrders.length} menunggu bayar).`
        );
      } catch {
        toast.error("Gagal menyegarkan data pesanan. Periksa koneksi internet.");
      } finally {
        setIsManualSyncing(false);
      }
    },
    [isManualSyncing]
  );

  function isScrolledAtTopForPull(target: EventTarget | null): boolean {
    if (typeof window === "undefined") return false;
    if (window.scrollY > 4) return false;
    let el = target instanceof HTMLElement ? target : null;
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight &&
        el.scrollTop > 4
      ) {
        return false;
      }
      el = el.parentElement;
    }
    return true;
  }

  function handleCashierTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (!isActiveTab || isManualSyncing || e.touches.length !== 1) return;
    if (!isScrolledAtTopForPull(e.target)) return;
    const touch = e.touches[0];
    if (!touch) return;
    pullTouchStartYRef.current = touch.clientY;
    pullTouchActiveRef.current = true;
  }

  function handleCashierTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (!pullTouchActiveRef.current || pullTouchStartYRef.current === null) {
      return;
    }
    if (e.touches.length !== 1) {
      pullTouchActiveRef.current = false;
      pullTouchStartYRef.current = null;
      setPullRefreshDistance(0);
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    const delta = touch.clientY - pullTouchStartYRef.current;
    if (delta <= 0) {
      pullTouchActiveRef.current = false;
      pullTouchStartYRef.current = null;
      setPullRefreshDistance(0);
      return;
    }
    if (delta > 12) {
      setPullRefreshDistance(Math.min(96, Math.round(delta * 0.55)));
    }
  }

  function handleCashierTouchEnd() {
    if (!pullTouchActiveRef.current) return;
    pullTouchActiveRef.current = false;
    pullTouchStartYRef.current = null;
    const pulledEnough = pullRefreshDistance >= 52;
    setPullRefreshDistance(0);
    if (pulledEnough) {
      void handleManualSyncOrders("pull");
    }
  }

  useEffect(() => {
    const activeFilter = historyFilterRef.current;
    if (
      activeFilter.startDate === propData.historyFilter.startDate &&
      activeFilter.endDate === propData.historyFilter.endDate
    ) {
      setLiveData(propData);
      return;
    }

    // Pertahankan filter tanggal riwayat yang sedang dipilih kasir saat router.refresh() SSR datang
    setLiveData((prev) => ({
      ...propData,
      recentOrders: prev.recentOrders,
      historyFilter: prev.historyFilter,
    }));
    void syncCashierWorkspaceAction({
      historyStartDate: activeFilter.startDate,
      historyEndDate: activeFilter.endDate,
    })
      .then((latest) => {
        if (
          historyFilterRef.current.startDate === activeFilter.startDate &&
          historyFilterRef.current.endDate === activeFilter.endDate
        ) {
          setLiveData(latest);
        }
      })
      .catch(() => {
        // Abaikan error sementara; sinkronisasi realtime/polling akan menyegarkan ulang
      });
  }, [propData]);

  useEffect(() => {
    onPendingCountChangeRef.current?.(initialData.pendingOrders.length);
  }, [initialData.pendingOrders.length]);

  const [activeTab, setActiveTab] = useState<"pending" | "history">(() => {
    if (
      initialOrderId &&
      !propData.pendingOrders.some((o) => o.id === initialOrderId) &&
      propData.recentOrders.some((o) => o.id === initialOrderId)
    ) {
      return "history";
    }
    if (
      initialOrderId &&
      propData.pendingOrders.some((o) => o.id === initialOrderId)
    ) {
      return "pending";
    }
    return initialCashierTab;
  });
  const [showDetailModal, setShowDetailModal] = useState<boolean>(() =>
    Boolean(
      initialOrderId &&
        !propData.pendingOrders.some((o) => o.id === initialOrderId) &&
        propData.recentOrders.some((o) => o.id === initialOrderId)
    )
  );
  const appliedInitialOrderIdRef = useRef<string | null>(
    initialOrderId &&
      (propData.pendingOrders.some((o) => o.id === initialOrderId) ||
        propData.recentOrders.some((o) => o.id === initialOrderId))
      ? initialOrderId
      : null
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    () =>
      (initialOrderId &&
      (propData.pendingOrders.some((o) => o.id === initialOrderId) ||
        propData.recentOrders.some((o) => o.id === initialOrderId))
        ? initialOrderId
        : null) ??
      (initialCashierTab === "history"
        ? initialData.recentOrders[0]?.id
        : initialData.pendingOrders[0]?.id) ??
      initialData.pendingOrders[0]?.id ??
      initialData.recentOrders[0]?.id ??
      null
  );

  useEffect(() => {
    if (!initialOrderId && initialCashierTab === "history") {
      setActiveTab("history");
      setShowDetailModal(false);
    }
  }, [initialCashierTab, initialOrderId]);

  useEffect(() => {
    if (!initialOrderId || appliedInitialOrderIdRef.current === initialOrderId) {
      return;
    }
    if (initialData.pendingOrders.some((o) => o.id === initialOrderId)) {
      appliedInitialOrderIdRef.current = initialOrderId;
      setActiveTab("pending");
      setSelectedOrderId(initialOrderId);
    } else if (initialData.recentOrders.some((o) => o.id === initialOrderId)) {
      appliedInitialOrderIdRef.current = initialOrderId;
      setActiveTab("history");
      setSelectedOrderId(initialOrderId);
      setShowDetailModal(true);
    }
  }, [initialOrderId, initialData.pendingOrders, initialData.recentOrders]);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "reconnecting"
  >("connecting");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() =>
    isAudioContextUnlocked()
  );
  const [selectedPayMethod, setSelectedPayMethod] = useState<
    "cash" | "qris" | "split"
  >(() =>
    initialData.pendingOrders[0]?.paymentChoice === "qris" ? "qris" : "cash"
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Realtime Presence: melacak order mana yang sedang dibuka oleh kasir lain
  const [otherCashiersByOrder, setOtherCashiersByOrder] = useState<
    Record<string, string[]>
  >({});

  // Mode panel aksi di kanan
  const [actionMode, setActionMode] = useState<
    "payment" | "revision" | "rebill" | "discount" | "entertain" | "cancel"
  >("payment");

  // State pembayaran tunai & split (tunai + QRIS)
  const [cashReceivedInput, setCashReceivedInput] = useState<string>("");
  const [splitCashInput, setSplitCashInput] = useState<string>("");
  const [splitQrisInput, setSplitQrisInput] = useState<string>("");

  // State Entertain (Menu Gratis)
  const [entertainReason, setEntertainReason] = useState<string>("");

  // State revisi item & Rebilling (Menu Habis)
  const [draftItems, setDraftItems] = useState<DraftRevisionItem[]>([]);
  const [revisionReason, setRevisionReason] = useState("");
  const [addProductId, setAddProductId] = useState<string>(
    initialData.products[0]?.id ?? ""
  );
  const [outOfStockProductIds, setOutOfStockProductIds] = useState<string[]>(
    []
  );
  const [rebillAlreadyPaid, setRebillAlreadyPaid] = useState<boolean>(true);
  const [rebillReason, setRebillReason] = useState<string>("Menu habis di outlet");

  // State diskon
  const [discountType, setDiscountType] = useState<
    "none" | "amount" | "percent"
  >("amount");
  const [discountValueInput, setDiscountValueInput] = useState<string>("");
  const [discountReason, setDiscountReason] = useState<string>("");

  // State pembatalan & refund (penuh maupun per item)
  const [cancelScope, setCancelScope] = useState<"full" | "partial">("full");
  const [voidItemQtys, setVoidItemQtys] = useState<Record<string, number>>({});
  const [cancelCategory, setCancelCategory] =
    useState<RefundReasonCategory>("outlet_fault");
  const [cancelReason, setCancelReason] = useState<string>("");
  const [showQrisPopup, setShowQrisPopup] = useState<boolean>(false);
  const [showReopenOpenBillModal, setShowReopenOpenBillModal] =
    useState<boolean>(false);
  const [reopenOpenBillReason, setReopenOpenBillReason] = useState<string>(
    "Penyesuaian / Split Pembayaran (Tunai + QRIS)"
  );
  const pendingSplitFocusOrderIdRef = useRef<string | null>(null);

  // State dialog pilihan cetak struk & station (Kasir, Bar, Checker, Dapur)
  const printController = useCashierPrintController(
    initialData.printerStations
  );
  const [printDialogTarget, setPrintDialogTarget] = useState<{
    orderId: string;
    orderNo: string;
    isOpenBill: boolean;
  } | null>(null);

  // Antrean Pop-up Order Baru Masuk & Alarm Aktif (tidak berhenti sebelum klik Terima Pesanan)
  const [incomingAlertQueue, setIncomingAlertQueue] = useState<
    IncomingOrderAlertItem[]
  >([]);

  const activeIncomingQueueItem = incomingAlertQueue[0] ?? null;
  const incomingOrderAlert = useMemo(() => {
    if (!activeIncomingQueueItem) return null;
    return (
      initialData.pendingOrders.find(
        (o) => o.id === activeIncomingQueueItem.orderId
      ) ?? null
    );
  }, [activeIncomingQueueItem, initialData.pendingOrders]);

  const ackOrderStorageKey = `cashier_ack_orders_${initialData.outlet.id}`;
  const ackClaimStorageKey = `cashier_ack_claims_${initialData.outlet.id}`;
  const incomingQueueLenRef = useRef(0);
  const hasQrisClaimAlertRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  incomingQueueLenRef.current = incomingAlertQueue.length;
  hasQrisClaimAlertRef.current = incomingAlertQueue.some(
    (a) => a.kind === "qris_claimed"
  );

  // Buka kunci AudioContext otomatis saat mount & interaksi pertama, dan langsung bunyikan alarm jika antrean menunggu
  useEffect(() => {
    const unsubscribe = subscribeAudioUnlockState(setAudioUnlocked);
    void unlockAudioContext().then((unlocked) => {
      if (
        unlocked &&
        soundEnabledRef.current &&
        incomingQueueLenRef.current > 0
      ) {
        orderAlarmService.restart(hasQrisClaimAlertRef.current);
      }
    });

    const handleFirstInteraction = () => {
      void unlockAudioContext().then((unlocked) => {
        if (
          unlocked &&
          soundEnabledRef.current &&
          incomingQueueLenRef.current > 0
        ) {
          orderAlarmService.restart(hasQrisClaimAlertRef.current);
        }
      });
    };
    window.addEventListener("pointerdown", handleFirstInteraction, {
      passive: true,
    });
    window.addEventListener("keydown", handleFirstInteraction, {
      passive: true,
    });

    return () => {
      unsubscribe();
      window.removeEventListener("pointerdown", handleFirstInteraction);
      window.removeEventListener("keydown", handleFirstInteraction);
    };
  }, []);

  // Deteksi order baru / klaim QRIS baru (termasuk order meja aktif yang masuk sebelum kasir membuka halaman ini)
  const hasCheckedInitialAlertsRef = useRef(false);
  const prevPendingIdsRef = useRef<Set<string>>(
    new Set(initialData.pendingOrders.map((o) => o.id))
  );
  const prevClaimedIdsRef = useRef<Set<string>>(
    new Set(
      initialData.pendingOrders
        .filter((o) => Boolean(o.customerClaimedPaidAt))
        .map((o) => o.id)
    )
  );

  useEffect(() => {
    const activePendingIds = new Set(
      initialData.pendingOrders.map((o) => o.id)
    );

    if (!hasCheckedInitialAlertsRef.current) {
      hasCheckedInitialAlertsRef.current = true;
      const ackedOrders = readAckIdSet(ackOrderStorageKey);
      const ackedClaims = readAckIdSet(ackClaimStorageKey);
      const initialAlerts = collectInitialUnacknowledgedAlerts({
        pendingOrders: initialData.pendingOrders,
        acknowledgedOrderIds: ackedOrders,
        acknowledgedClaimOrderIds: ackedClaims,
      });
      if (initialAlerts.length > 0) {
        setIncomingAlertQueue((prev) =>
          mergeIncomingAlertQueue({
            currentQueue: prev,
            newAlerts: initialAlerts,
            activePendingOrders: initialData.pendingOrders,
          })
        );
      }
      prevPendingIdsRef.current = activePendingIds;
      prevClaimedIdsRef.current = new Set(
        initialData.pendingOrders
          .filter((o) => Boolean(o.customerClaimedPaidAt))
          .map((o) => o.id)
      );
      return;
    }

    const newAlerts = collectNewIncomingOrderAlerts({
      prevPendingIds: prevPendingIdsRef.current,
      prevClaimedIds: prevClaimedIdsRef.current,
      pendingOrders: initialData.pendingOrders,
    });

    setIncomingAlertQueue((prev) =>
      mergeIncomingAlertQueue({
        currentQueue: prev,
        newAlerts,
        activePendingOrders: initialData.pendingOrders,
      })
    );

    prevPendingIdsRef.current = activePendingIds;
    prevClaimedIdsRef.current = new Set(
      initialData.pendingOrders
        .filter((o) => Boolean(o.customerClaimedPaidAt))
        .map((o) => o.id)
    );
  }, [initialData.pendingOrders, ackOrderStorageKey, ackClaimStorageKey]);

  // Pastikan bunyi beep berjalan terus selama masih ada antrean order masuk & restart saat AudioContext baru terbuka
  useEffect(() => {
    if (soundEnabled && incomingAlertQueue.length > 0) {
      const hasQrisClaim = incomingAlertQueue.some(
        (a) => a.kind === "qris_claimed"
      );
      if (audioUnlocked) {
        orderAlarmService.restart(hasQrisClaim);
      } else {
        orderAlarmService.start(hasQrisClaim);
      }
    } else {
      orderAlarmService.stop();
    }
  }, [incomingAlertQueue, soundEnabled, audioUnlocked]);

  // Hentikan alarm saat komponen dilepas (unmount)
  useEffect(() => {
    return () => {
      orderAlarmService.stop();
    };
  }, []);

  const acknowledgeIncomingOrder = useCallback(
    (orderId: string) => {
      const activeIds = new Set(initialData.pendingOrders.map((o) => o.id));
      const order = initialData.pendingOrders.find((o) => o.id === orderId);
      const ackedOrders = readAckIdSet(ackOrderStorageKey);
      ackedOrders.add(orderId);
      writeAckIdSet(ackOrderStorageKey, ackedOrders, activeIds);

      if (order?.customerClaimedPaidAt) {
        const ackedClaims = readAckIdSet(ackClaimStorageKey);
        ackedClaims.add(orderId);
        writeAckIdSet(ackClaimStorageKey, ackedClaims, activeIds);
      }

      setIncomingAlertQueue((prev) =>
        prev.filter((item) => item.orderId !== orderId)
      );
    },
    [initialData.pendingOrders, ackOrderStorageKey, ackClaimStorageKey]
  );

  const acknowledgeAllIncomingOrders = useCallback(() => {
    const activeIds = new Set(initialData.pendingOrders.map((o) => o.id));
    const ackedOrders = readAckIdSet(ackOrderStorageKey);
    const ackedClaims = readAckIdSet(ackClaimStorageKey);
    for (const o of initialData.pendingOrders) {
      ackedOrders.add(o.id);
      if (o.customerClaimedPaidAt) {
        ackedClaims.add(o.id);
      }
    }
    writeAckIdSet(ackOrderStorageKey, ackedOrders, activeIds);
    writeAckIdSet(ackClaimStorageKey, ackedClaims, activeIds);
    setIncomingAlertQueue([]);
  }, [initialData.pendingOrders, ackOrderStorageKey, ackClaimStorageKey]);

  const allOrders = useMemo(
    () => [...initialData.pendingOrders, ...initialData.recentOrders],
    [initialData.pendingOrders, initialData.recentOrders]
  );

  const selectedOrder: CashierOrderCardView | null = useMemo(() => {
    if (!selectedOrderId) return null;
    return allOrders.find((o) => o.id === selectedOrderId) ?? null;
  }, [allOrders, selectedOrderId]);

  const selectOrder = useCallback((order: CashierOrderCardView) => {
    setSelectedOrderId(order.id);
    setActionMode("payment");
    setSelectedPayMethod(order.paymentChoice === "qris" ? "qris" : "cash");
    setCashReceivedInput(String(order.total));
    setDraftItems(
      order.items.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        unitPrice: item.unitPrice,
        qty: item.qty,
        note: item.note ?? "",
      }))
    );
    setRevisionReason("");
    setDiscountType(order.discount > 0 ? "amount" : "amount");
    setDiscountValueInput(order.discount > 0 ? String(order.discount) : "");
    setDiscountReason(order.discountReason ?? "");
    setEntertainReason("");
    setCancelScope("full");
    setVoidItemQtys({});
    setCancelCategory("outlet_fault");
    setCancelReason("");
  }, []);

  const prevSelectedIdRef = useRef<string | null>(selectedOrderId);
  const prevSelectedTotalRef = useRef<number | null>(selectedOrder?.total ?? null);

  // Sinkronisasi default input ketika order yang dipilih berubah atau totalnya berubah
  useEffect(() => {
    if (!selectedOrder) {
      prevSelectedIdRef.current = null;
      prevSelectedTotalRef.current = null;
      const fallback =
        activeTab === "pending"
          ? initialData.pendingOrders[0]
          : initialData.recentOrders[0];
      if (fallback) {
        selectOrder(fallback);
      }
      return;
    }
    const orderChanged = prevSelectedIdRef.current !== selectedOrder.id;
    const totalChanged = prevSelectedTotalRef.current !== selectedOrder.total;
    if (
      pendingSplitFocusOrderIdRef.current === selectedOrder.id &&
      selectedOrder.status === "pending"
    ) {
      pendingSplitFocusOrderIdRef.current = null;
      prevSelectedIdRef.current = selectedOrder.id;
      prevSelectedTotalRef.current = selectedOrder.total;
      const halfCash = Math.floor(selectedOrder.total / 2);
      const remQris = selectedOrder.total - halfCash;
      setActionMode("payment");
      setSelectedPayMethod("split");
      setSplitCashInput(String(halfCash));
      setSplitQrisInput(String(remQris));
      setCashReceivedInput(String(halfCash));
      return;
    }
    if (orderChanged) {
      prevSelectedIdRef.current = selectedOrder.id;
      setSelectedPayMethod(
        selectedOrder.paymentChoice === "qris" ? "qris" : "cash"
      );
    }
    if (orderChanged || totalChanged) {
      prevSelectedTotalRef.current = selectedOrder.total;
      setCashReceivedInput(String(selectedOrder.total));
    }
  }, [
    selectedOrder,
    activeTab,
    initialData.pendingOrders,
    initialData.recentOrders,
    selectOrder,
  ]);

  const selectedOrderIdRef = useRef<string | null>(selectedOrderId);
  const presenceChannelRef = useRef<ReturnType<
    ReturnType<typeof createSupabaseBrowserClient>["channel"]
  > | null>(null);
  const presenceSubscribedRef = useRef(false);

  useEffect(() => {
    selectedOrderIdRef.current = selectedOrderId;
    if (!presenceSubscribedRef.current || !presenceChannelRef.current) return;
    void presenceChannelRef.current.track({
      userId: initialData.staff.userId,
      fullName: initialData.staff.fullName,
      selectedOrderId,
      updatedAt: new Date().toISOString(),
    });
  }, [selectedOrderId, initialData.staff.userId, initialData.staff.fullName]);

  // Langganan Supabase Realtime (Postgres Changes orders + Broadcast instan + Presence antar kasir)
  // Dilengkapi sync langsung state klien tanpa refresh penuh, pemantauan WebSocket, auto-reconnect, & polling adaptif
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let reconnectAttempt = 0;
    let dbSubscribed = false;
    let broadcastSubscribed = false;
    let activeDbChannel: ReturnType<typeof supabase.channel> | null = null;
    let activeBroadcastChannel: ReturnType<typeof supabase.channel> | null = null;
    let pendingSyncOnVisible = false;

    const syncCashierNow = async (alsoRefreshRouter = false) => {
      if (disposed) return;
      if (typeof document !== "undefined" && document.hidden) {
        pendingSyncOnVisible = true;
        return;
      }
      pendingSyncOnVisible = false;
      if (syncInFlightRef.current) {
        syncQueuedRef.current = true;
        return;
      }
      syncInFlightRef.current = true;
      try {
        const latest = await syncCashierWorkspaceAction({
          historyStartDate: historyFilterRef.current.startDate,
          historyEndDate: historyFilterRef.current.endDate,
        });
        if (!disposed) {
          setLiveData(latest);
          onPendingCountChangeRef.current?.(latest.pendingOrders.length);
        }
        if (alsoRefreshRouter && !disposed) {
          startTransition(() => {
            router.refresh();
          });
        }
      } catch {
        if (alsoRefreshRouter && !disposed) {
          startTransition(() => {
            router.refresh();
          });
        }
      } finally {
        syncInFlightRef.current = false;
        if (syncQueuedRef.current && !disposed) {
          syncQueuedRef.current = false;
          void syncCashierNow(false);
        }
      }
    };

    const scheduleRefresh = () => {
      if (disposed) return;
      if (typeof document !== "undefined" && document.hidden) {
        pendingSyncOnVisible = true;
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        // Sinkronkan state langsung di background agar alarm bip berbunyi instan tanpa me-refresh seluruh halaman RSC
        void syncCashierNow(false);
      }, 100);
    };

    const syncConnectionStatus = () => {
      if (disposed) return;
      if (dbSubscribed || broadcastSubscribed) {
        setRealtimeStatus("connected");
      } else if (reconnectAttempt > 0) {
        setRealtimeStatus("reconnecting");
      } else {
        setRealtimeStatus("connecting");
      }
    };

    const cleanupLiveChannels = async () => {
      const dbCh = activeDbChannel;
      const bcCh = activeBroadcastChannel;
      activeDbChannel = null;
      activeBroadcastChannel = null;
      await Promise.all([
        dbCh ? supabase.removeChannel(dbCh) : Promise.resolve(),
        bcCh ? supabase.removeChannel(bcCh) : Promise.resolve(),
      ]);
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer) return;
      const delayMs = Math.min(5000, 1200 * Math.pow(1.5, reconnectAttempt));
      reconnectAttempt += 1;
      syncConnectionStatus();
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void connectLiveChannels();
      }, delayMs);
    };

    const connectLiveChannels = async () => {
      if (disposed) return;
      await cleanupLiveChannels();
      if (disposed) return;
      dbSubscribed = false;
      broadcastSubscribed = false;
      syncConnectionStatus();

      const suffix = reconnectAttempt > 0 ? `-r${reconnectAttempt}` : "";

      const dbChannel = supabase
        .channel(`cashier-orders-${initialData.outlet.id}${suffix}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "orders",
            filter: `outlet_id=eq.${initialData.outlet.id}`,
          },
          () => {
            scheduleRefresh();
          }
        )
        .subscribe((status) => {
          if (disposed) return;
          if (status === "SUBSCRIBED") {
            dbSubscribed = true;
            reconnectAttempt = 0;
            syncConnectionStatus();
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            dbSubscribed = false;
            syncConnectionStatus();
            if (!broadcastSubscribed) {
              scheduleReconnect();
            }
          }
        });

      const broadcastChannel = supabase
        .channel(getOutletOrdersLiveTopic(initialData.outlet.id), {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: ORDER_REALTIME_EVENT }, () => {
          scheduleRefresh();
        })
        .subscribe((status) => {
          if (disposed) return;
          if (status === "SUBSCRIBED") {
            broadcastSubscribed = true;
            reconnectAttempt = 0;
            syncConnectionStatus();
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            broadcastSubscribed = false;
            syncConnectionStatus();
            if (!dbSubscribed) {
              scheduleReconnect();
            }
          }
        });

      activeDbChannel = dbChannel;
      activeBroadcastChannel = broadcastChannel;
    };

    void connectLiveChannels();

    const presenceChannel = supabase.channel(
      `cashier-presence-${initialData.outlet.id}`,
      {
        config: {
          presence: {
            key: initialData.staff.userId,
          },
        },
      }
    );
    presenceChannelRef.current = presenceChannel;
    presenceSubscribedRef.current = false;

    presenceChannel
      .on("presence", { event: "sync" }, () => {
        const state = presenceChannel.presenceState<PresencePayload>();
        const map: Record<string, string[]> = {};
        for (const [key, presences] of Object.entries(state)) {
          if (key === initialData.staff.userId) continue;
          for (const p of presences) {
            if (p.selectedOrderId) {
              const list = map[p.selectedOrderId] ?? [];
              if (!list.includes(p.fullName)) {
                list.push(p.fullName);
              }
              map[p.selectedOrderId] = list;
            }
          }
        }
        setOtherCashiersByOrder(map);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          presenceSubscribedRef.current = true;
          await presenceChannel.track({
            userId: initialData.staff.userId,
            fullName: initialData.staff.fullName,
            selectedOrderId: selectedOrderIdRef.current,
            updatedAt: new Date().toISOString(),
          });
        }
      });

    // Polling ringan cadangan di background: tiap 2 detik jika WebSocket putus, atau tiap 20 detik saat WebSocket sehat
    let pollTick = 0;
    const interval = setInterval(() => {
      if (disposed || document.hidden) return;
      pollTick += 1;
      const isLiveHealthy = dbSubscribed || broadcastSubscribed;
      if (!isLiveHealthy || pollTick % 10 === 0) {
        void syncCashierNow(false);
      }
    }, 2000);

    const handleVisibilityOrOnline = () => {
      if (document.hidden) return;
      if (!dbSubscribed && !broadcastSubscribed) {
        void connectLiveChannels();
      }
      if (pendingSyncOnVisible) {
        void syncCashierNow(false);
      } else {
        scheduleRefresh();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrOnline);
    window.addEventListener("online", handleVisibilityOrOnline);
    window.addEventListener("focus", handleVisibilityOrOnline);

    return () => {
      disposed = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityOrOnline);
      window.removeEventListener("online", handleVisibilityOrOnline);
      window.removeEventListener("focus", handleVisibilityOrOnline);
      presenceSubscribedRef.current = false;
      presenceChannelRef.current = null;
      void cleanupLiveChannels();
      void supabase.removeChannel(presenceChannel);
    };
  }, [
    initialData.outlet.id,
    initialData.staff.userId,
    initialData.staff.fullName,
    router,
  ]);

  const qrisClaimedPendingOrders = useMemo(
    () =>
      initialData.pendingOrders.filter((o) =>
        Boolean(o.customerClaimedPaidAt)
      ),
    [initialData.pendingOrders]
  );

  const displayedOrders = useMemo(() => {
    const sourceList =
      activeTab === "pending"
        ? initialData.pendingOrders
        : initialData.recentOrders;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(
      (o) =>
        o.orderNo.toLowerCase().includes(q) ||
        o.tableName.toLowerCase().includes(q) ||
        String(o.total).includes(q)
    );
  }, [
    activeTab,
    initialData.pendingOrders,
    initialData.recentOrders,
    searchQuery,
  ]);

  const todayHistoryPreset = getCashierHistoryPresetRange("today");
  const yesterdayHistoryPreset = getCashierHistoryPresetRange("yesterday");
  const sevenDayHistoryPreset = getCashierHistoryPresetRange("7d");

  const activeHistoryPreset: CashierHistoryPresetKey | null =
    initialData.historyFilter.startDate === todayHistoryPreset.startDate &&
    initialData.historyFilter.endDate === todayHistoryPreset.endDate
      ? "today"
      : initialData.historyFilter.startDate ===
            yesterdayHistoryPreset.startDate &&
          initialData.historyFilter.endDate === yesterdayHistoryPreset.endDate
        ? "yesterday"
        : initialData.historyFilter.startDate ===
              sevenDayHistoryPreset.startDate &&
            initialData.historyFilter.endDate === sevenDayHistoryPreset.endDate
          ? "7d"
          : null;

  const handleApplyHistoryDateRange = useCallback(
    async (rawStart: string, rawEnd: string) => {
      const start = rawStart || rawEnd;
      const end = rawEnd || rawStart;
      if (!start || !end) return;

      const [resolvedStart, resolvedEnd] =
        start <= end ? [start, end] : [end, start];
      historyFilterRef.current = {
        startDate: resolvedStart,
        endDate: resolvedEnd,
      };
      setDraftHistoryStart(resolvedStart);
      setDraftHistoryEnd(resolvedEnd);
      setIsFilteringHistory(true);
      try {
        const latest = await syncCashierWorkspaceAction({
          historyStartDate: resolvedStart,
          historyEndDate: resolvedEnd,
        });
        setLiveData(latest);
        historyFilterRef.current = {
          startDate: latest.historyFilter.startDate,
          endDate: latest.historyFilter.endDate,
        };
        setDraftHistoryStart(latest.historyFilter.startDate);
        setDraftHistoryEnd(latest.historyFilter.endDate);
        onPendingCountChangeRef.current?.(latest.pendingOrders.length);
        const firstRecent = latest.recentOrders[0];
        if (firstRecent) {
          const keepSelected = latest.recentOrders.find(
            (o) => o.id === selectedOrderIdRef.current
          );
          if (!keepSelected) {
            selectOrder(firstRecent);
          }
        } else {
          setSelectedOrderId(null);
        }
      } catch {
        setFeedback({
          type: "error",
          text: "Gagal memuat riwayat order untuk tanggal tersebut. Coba lagi.",
        });
      } finally {
        setIsFilteringHistory(false);
      }
    },
    [selectOrder]
  );

  function handleSelectHistoryPreset(preset: CashierHistoryPresetKey) {
    const range = getCashierHistoryPresetRange(preset);
    void handleApplyHistoryDateRange(range.startDate, range.endDate);
  }

  function handleSubmitHistoryDateRange(e: React.FormEvent) {
    e.preventDefault();
    if (!draftHistoryStart && !draftHistoryEnd) return;
    void handleApplyHistoryDateRange(draftHistoryStart, draftHistoryEnd);
  }

  function handleSwitchTab(nextTab: "pending" | "history") {
    setActiveTab(nextTab);
    setShowDetailModal(false);
    try {
      if (window.location.pathname === "/kasir") {
        const nextUrl =
          nextTab === "history" ? "/kasir?tab=history" : "/kasir";
        window.history.replaceState(null, "", nextUrl);
      }
    } catch {
      // Abaikan jika browser membatasi history API
    }
    const list =
      nextTab === "pending"
        ? initialData.pendingOrders
        : initialData.recentOrders;
    const firstItem = list[0];
    if (firstItem) {
      const existsInTab = list.some((o) => o.id === selectedOrderId);
      if (!existsInTab) {
        selectOrder(firstItem);
      }
    } else {
      setSelectedOrderId(null);
    }
  }

  const qrisPopupSvgMarkup = useMemo(() => {
    const raw = (initialData.outlet.qrisRawPayload ?? "").trim();
    if (raw.startsWith("data:image/")) return null;
    const source = raw.startsWith("000201")
      ? raw
      : DEFAULT_FALLBACK_STATIC_QRIS;
    try {
      return generateQrSvgString(source, 2);
    } catch {
      return generateQrSvgString(DEFAULT_FALLBACK_STATIC_QRIS, 2);
    }
  }, [initialData.outlet.qrisRawPayload]);

  const parsedCashReceived = useMemo(() => {
    const clean = cashReceivedInput.replace(/[^\d]/g, "");
    return clean ? Number(clean) : 0;
  }, [cashReceivedInput]);

  const parsedSplitCash = useMemo(() => {
    const clean = splitCashInput.replace(/[^\d]/g, "");
    return clean ? Number(clean) : 0;
  }, [splitCashInput]);

  const parsedSplitQris = useMemo(() => {
    const clean = splitQrisInput.replace(/[^\d]/g, "");
    return clean ? Number(clean) : 0;
  }, [splitQrisInput]);

  const cashShortfall = selectedOrder
    ? Math.max(0, selectedOrder.total - parsedCashReceived)
    : 0;
  const cashChangePreview = selectedOrder
    ? Math.max(0, parsedCashReceived - selectedOrder.total)
    : 0;
  const splitInvalid = selectedOrder
    ? parsedSplitCash <= 0 ||
      parsedSplitQris <= 0 ||
      parsedSplitCash + parsedSplitQris !== selectedOrder.total ||
      parsedCashReceived < parsedSplitCash
    : true;
  const splitChangePreview = Math.max(0, parsedCashReceived - parsedSplitCash);

  async function handleVerifyQrisPayment() {
    if (!selectedOrder) return;
    acknowledgeIncomingOrder(selectedOrder.id);
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await processOrderPaymentAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        method: "qris",
        amountReceived: selectedOrder.total,
      });
      let extraPrintNote = "";
      if (res.ok && res.orderId) {
        const autoRes = await printController.dispatchAutoPrint({
          orderId: res.orderId,
          trigger: "cashier_paid",
        });
        if (autoRes.summaryText) {
          extraPrintNote = ` • ${autoRes.summaryText}`;
        }
      }
      setFeedback({
        type: res.ok ? "success" : "error",
        text: `${res.message}${extraPrintNote}`,
      });
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAcceptCashPayment() {
    if (!selectedOrder) return;
    acknowledgeIncomingOrder(selectedOrder.id);
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await processOrderPaymentAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        method: "cash",
        amountReceived: parsedCashReceived,
      });
      let extraPrintNote = "";
      if (res.ok && res.orderId) {
        const autoRes = await printController.dispatchAutoPrint({
          orderId: res.orderId,
          trigger: "cashier_paid",
        });
        if (autoRes.summaryText) {
          extraPrintNote = ` • ${autoRes.summaryText}`;
        }
      }
      setFeedback({
        type: res.ok ? "success" : "error",
        text: `${res.message}${extraPrintNote}`,
      });
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAcceptSplitPayment() {
    if (!selectedOrder) return;
    acknowledgeIncomingOrder(selectedOrder.id);
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await processOrderPaymentAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        method: "split",
        amountReceived: parsedCashReceived + parsedSplitQris,
        splitCashAmount: parsedSplitCash,
        splitCashReceived: parsedCashReceived,
        splitQrisAmount: parsedSplitQris,
      });
      let extraPrintNote = "";
      if (res.ok && res.orderId) {
        const autoRes = await printController.dispatchAutoPrint({
          orderId: res.orderId,
          trigger: "cashier_paid",
        });
        if (autoRes.summaryText) {
          extraPrintNote = ` • ${autoRes.summaryText}`;
        }
      }
      setFeedback({
        type: res.ok ? "success" : "error",
        text: `${res.message}${extraPrintNote}`,
      });
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConvertToOpenBill() {
    if (!selectedOrder || selectedOrder.isOpenBill) return;
    acknowledgeIncomingOrder(selectedOrder.id);
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const targetOrderId = selectedOrder.id;
      const res = await convertPendingOrderToOpenBillAction({
        orderId: targetOrderId,
        expectedVersion: selectedOrder.version,
      });

      if (res.ok) {
        setLiveData((prev) => ({
          ...prev,
          pendingOrders: prev.pendingOrders.map((ord) =>
            ord.id === targetOrderId
              ? {
                  ...ord,
                  isOpenBill: true,
                  openBillKitchenStatus: "new",
                  expiresAt: null,
                  version: ord.version + 1,
                }
              : ord
          ),
        }));
      }

      let extraPrintNote = "";
      if (res.ok && res.orderId) {
        const autoRes = await printController.dispatchAutoPrint({
          orderId: res.orderId,
          trigger: "open_bill",
          onlyLatestKitchenBatch: true,
          receipt: res.receiptDetail,
        });
        if (autoRes.summaryText) {
          extraPrintNote = ` • ${autoRes.summaryText}`;
        }
      }

      setFeedback({
        type: res.ok ? "success" : "error",
        text: `${res.message}${extraPrintNote}`,
      });
      if (res.ok) {
        toast.success("Order dijadikan Open Bill — timer dihapus & masuk Dapur.");
      } else {
        toast.error(res.message);
      }
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmReopenToOpenBill() {
    if (!selectedOrder) return;
    const cleanReason = reopenOpenBillReason.trim();
    if (cleanReason.length < 3) {
      toast.error("Alasan membuka Open Bill wajib diisi minimal 3 karakter.");
      return;
    }

    const targetOrder = selectedOrder;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await reopenPaidOrderToOpenBillAction({
        orderId: targetOrder.id,
        expectedVersion: targetOrder.version,
        reason: cleanReason,
      });

      if (!res.ok) {
        setFeedback({ type: "error", text: res.message });
        toast.error(res.message);
        return;
      }

      const preservedKitchenStatus = mapSettledStatusToOpenBillKitchenStatus(
        targetOrder.status
      );
      const reopenedCard: CashierOrderCardView = {
        ...targetOrder,
        status: "pending",
        isOpenBill: true,
        openBillKitchenStatus: preservedKitchenStatus,
        paidAt: null,
        expiresAt: null,
        payment: null,
        version: targetOrder.version + 1,
      };

      pendingSplitFocusOrderIdRef.current = targetOrder.id;
      setShowReopenOpenBillModal(false);
      setLiveData((prev) => ({
        ...prev,
        pendingOrders: [
          reopenedCard,
          ...prev.pendingOrders.filter((o) => o.id !== targetOrder.id),
        ],
        recentOrders: prev.recentOrders.filter((o) => o.id !== targetOrder.id),
      }));
      setActiveTab("pending");
      setSelectedOrderId(targetOrder.id);
      setActionMode("payment");
      const halfCash = Math.floor(targetOrder.total / 2);
      const remQris = targetOrder.total - halfCash;
      setSplitCashInput(String(halfCash));
      setSplitQrisInput(String(remQris));
      setCashReceivedInput(String(halfCash));
      setSelectedPayMethod("split");

      setFeedback({ type: "success", text: res.message });
      toast.success(res.message);
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleUpdateDraftQty(index: number, delta: number) {
    setDraftItems((prev) => {
      const next = [...prev];
      const target = next[index];
      if (!target) return prev;
      const newQty = target.qty + delta;
      if (newQty <= 0) {
        next.splice(index, 1);
      } else {
        next[index] = { ...target, qty: newQty };
      }
      return next;
    });
  }

  function handleAddProductToDraft() {
    if (!addProductId) return;
    const prod = initialData.products.find((p) => p.id === addProductId);
    if (!prod) return;

    setDraftItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.productId === prod.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        const curr = next[existingIdx];
        if (curr) {
          next[existingIdx] = { ...curr, qty: curr.qty + 1 };
        }
        return next;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          unitPrice: prod.price,
          qty: 1,
          note: "",
        },
      ];
    });
  }

  async function handleSaveRevision() {
    if (!selectedOrder) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await revisePendingOrderItemsAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        reason: revisionReason,
        items: draftItems.map((i) => ({
          productId: i.productId,
          qty: i.qty,
          note: i.note.trim() || null,
        })),
      });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setActionMode("payment");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleApplyDiscount(removeDiscount = false) {
    if (!selectedOrder) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const numericValue = removeDiscount
        ? 0
        : Number(discountValueInput.replace(/[^\d.]/g, "")) || 0;
      const res = await applyOrderDiscountAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        discountType: removeDiscount ? "none" : discountType,
        discountValue: numericValue,
        reason: discountReason,
      });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setActionMode("payment");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleMarkEntertain() {
    if (!selectedOrder) return;
    acknowledgeIncomingOrder(selectedOrder.id);
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await markOrderAsEntertainAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        reason: entertainReason,
      });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setActionMode("payment");
        setEntertainReason("");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancelOrder() {
    if (!selectedOrder) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const isPaidLike =
        selectedOrder.status === "paid" ||
        selectedOrder.status === "ready" ||
        selectedOrder.status === "served";

      const itemsToVoid = selectedOrder.items
        .map((item) => ({
          orderItemId: item.id,
          cancelQty: Math.min(item.qty, Math.max(0, voidItemQtys[item.id] ?? 0)),
        }))
        .filter((entry) => entry.cancelQty > 0);

      const res =
        isPaidLike && cancelScope === "partial"
          ? await voidPaidOrderItemsAction({
              orderId: selectedOrder.id,
              expectedVersion: selectedOrder.version,
              reasonCategory: cancelCategory,
              reason: cancelReason,
              itemsToVoid,
              outOfStockProductIds,
            })
          : await cancelOrderWithRefundAction({
              orderId: selectedOrder.id,
              expectedVersion: selectedOrder.version,
              reasonCategory: cancelCategory,
              reason: cancelReason,
              outOfStockProductIds,
            });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setActionMode("payment");
        setVoidItemQtys({});
        setCancelScope("full");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRebillOrder() {
    if (!selectedOrder) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const alreadyPaidAmt =
        selectedOrder.status === "paid" ||
        selectedOrder.status === "ready" ||
        rebillAlreadyPaid
          ? selectedOrder.total
          : 0;

      const res = await rebillOrderAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        reason: rebillReason.trim() || "Menu habis — ganti pesanan",
        outOfStockProductIds,
        alreadyPaidAmount: alreadyPaidAmt,
        settleImmediately: alreadyPaidAmt > 0,
        settlementMethod:
          selectedOrder.payment?.method ?? selectedOrder.paymentChoice ?? "qris",
        items: draftItems.map((i) => ({
          productId: i.productId,
          qty: i.qty,
          note: i.note.trim() || null,
        })),
      });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setActionMode("payment");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCancelBecauseOutOfStock() {
    if (!selectedOrder) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const outNames = selectedOrder.items
        .filter((i) => outOfStockProductIds.includes(i.productId))
        .map((i) => i.productName);
      const reasonText =
        outNames.length > 0
          ? `Maaf, Menu Habis (${outNames.join(", ")}) — Silakan pilih menu lain`
          : rebillReason.trim() || "Maaf, menu yang dipesan sedang habis";

      const res = await cancelOrderWithRefundAction({
        orderId: selectedOrder.id,
        expectedVersion: selectedOrder.version,
        reasonCategory: "outlet_fault",
        reason: reasonText,
        outOfStockProductIds,
      });
      setFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        setActionMode("payment");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="contents">
      <div
        className={isActiveTab ? "space-y-4" : "hidden"}
        onTouchStart={handleCashierTouchStart}
        onTouchMove={handleCashierTouchMove}
        onTouchEnd={handleCashierTouchEnd}
        onTouchCancel={handleCashierTouchEnd}
      >
        {(pullRefreshDistance > 16 || isManualSyncing) && (
          <div className="flex items-center justify-center rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/90 dark:bg-sky-950/50 px-3 py-2 text-xs font-semibold text-sky-900 dark:text-sky-200 transition-all">
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${
                isManualSyncing || pullRefreshDistance >= 52
                  ? "animate-spin"
                  : ""
              }`}
            />
            {isManualSyncing
              ? "Memperbarui pesanan masuk (Bluetooth tetap tersambung)..."
              : pullRefreshDistance >= 52
                ? "Lepas untuk cek pesanan masuk"
                : "Tarik ke bawah untuk cek pesanan masuk"}
          </div>
        )}
        {/* Peringatan Autoplay Browser jika Suara Beep Belum Dibuka Kuncinya */}
      {soundEnabled && !audioUnlocked && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <Volume2 className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span>
              Browser menahan bunyi alarm sebelum ada interaksi. Klik tombol di
              samping agar suara <strong>beep</strong> order masuk berbunyi
              otomatis.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              void unlockAudioContext().then((unlocked) => {
                if (unlocked) playNotificationBeep(false);
              });
            }}
            className="min-h-11 bg-amber-600 font-bold text-white hover:bg-amber-700"
          >
            Aktifkan Suara Alarm Kasir
          </Button>
        </div>
      )}

      {/* Banner Notifikasi Real-time Konfirmasi QRIS dari Meja */}
      {qrisClaimedPendingOrders.length > 0 && (
        <div className="rounded-xl border-2 border-emerald-500 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-950 dark:text-emerald-200">
                <Bell className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Notifikasi Pembayaran QRIS Masuk (
                {qrisClaimedPendingOrders.length} Meja Menunggu Verifikasi)
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                Pelanggan menekan tombol &ldquo;Saya Sudah Bayar&rdquo;. Cocokkan{" "}
                <strong>Nomor Meja + Nominal Tagihan</strong> pada mutasi QRIS
                toko, lalu klik <strong>Pembayaran Sesuai</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {qrisClaimedPendingOrders.map((ord) => (
                <Button
                  key={ord.id}
                  type="button"
                  size="sm"
                  onClick={() => {
                    setActiveTab("pending");
                    selectOrder(ord);
                  }}
                  className="bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  {ord.tableName} • {formatRupiah(ord.total)} (#{ord.orderNo})
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              : "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200"
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setFeedback(null)}
            >
              Tutup
            </Button>
          </div>
        </div>
      )}

      {/* Header Bar Kasir */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={activeTab === "pending" ? "default" : "outline"}
            onClick={() => handleSwitchTab("pending")}
          >
            Menunggu Pembayaran ({initialData.pendingOrders.length})
          </Button>
          <Button
            type="button"
            variant={activeTab === "history" ? "default" : "outline"}
            onClick={() => handleSwitchTab("history")}
          >
            Riwayat &amp; Status Order ({initialData.recentOrders.length})
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              realtimeStatus === "connected"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
            }`}
            title={
              realtimeStatus === "connected"
                ? "WebSocket Realtime aktif"
                : "Menyambungkan ulang koneksi Realtime (polling cadangan aktif)"
            }
          >
            {realtimeStatus === "connected" ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {realtimeStatus === "connected"
                ? "Realtime Live"
                : realtimeStatus === "reconnecting"
                  ? "Menyambung Ulang..."
                  : "Menghubungkan..."}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={isManualSyncing}
            onClick={() => void handleManualSyncOrders("button")}
            title="Cek pesanan masuk terbaru tanpa memutus koneksi printer Bluetooth"
            className="min-h-11"
          >
            <RefreshCw
              className={`mr-1.5 h-4 w-4 ${isManualSyncing ? "animate-spin" : ""}`}
            />
            {isManualSyncing ? "Memuat..." : "Refresh Pesanan"}
          </Button>
          <Input
            type="search"
            placeholder="Cari no order / meja / atas nama / nominal..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-56 sm:w-60"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) {
                void unlockAudioContext().then(() => {
                  playNotificationBeep(false);
                });
              }
            }}
          >
            {soundEnabled ? (
              <>
                <Volume2 className="mr-1.5 h-4 w-4" />
                Suara Aktif
              </>
            ) : (
              <>
                <VolumeX className="mr-1.5 h-4 w-4" />
                Suara Mati
              </>
            )}
          </Button>
          <Link href="/order-manual">
            <Button type="button" variant="secondary">
              + Buat Order Manual
            </Button>
          </Link>
        </div>
      </div>

      <CashierPrinterToolbar
        printerStations={initialData.printerStations}
        prefs={printController.prefs}
        updatePrefs={printController.updatePrefs}
        stationBtStates={printController.stationBtStates}
        defaultBtState={printController.defaultBtState}
        isAutoPrinting={printController.isAutoPrinting}
        onReconnectAll={printController.reconnectAll}
      />

      {activeTab === "history" && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-slate-300">
              <CalendarRange className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Filter Tanggal:
            </span>
            <Button
              type="button"
              size="sm"
              variant={activeHistoryPreset === "today" ? "default" : "outline"}
              disabled={isFilteringHistory}
              onClick={() => handleSelectHistoryPreset("today")}
              className="min-h-[44px]"
            >
              Hari Ini
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                activeHistoryPreset === "yesterday" ? "default" : "outline"
              }
              disabled={isFilteringHistory}
              onClick={() => handleSelectHistoryPreset("yesterday")}
              className="min-h-[44px]"
            >
              Kemarin
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeHistoryPreset === "7d" ? "default" : "outline"}
              disabled={isFilteringHistory}
              onClick={() => handleSelectHistoryPreset("7d")}
              className="min-h-[44px]"
            >
              7 Hari Terakhir
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={handleSubmitHistoryDateRange}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-950 px-2.5 min-h-[44px]">
                <input
                  type="date"
                  aria-label="Dari tanggal riwayat"
                  value={draftHistoryStart}
                  disabled={isFilteringHistory}
                  onChange={(e) => setDraftHistoryStart(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-zinc-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                />
                <span className="text-xs text-zinc-400">–</span>
                <input
                  type="date"
                  aria-label="Sampai tanggal riwayat"
                  value={draftHistoryEnd}
                  disabled={isFilteringHistory}
                  onChange={(e) => setDraftHistoryEnd(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-zinc-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                disabled={
                  isFilteringHistory || (!draftHistoryStart && !draftHistoryEnd)
                }
                className="min-h-[44px]"
              >
                Terapkan
              </Button>
              {activeHistoryPreset !== "today" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isFilteringHistory}
                  onClick={() => handleSelectHistoryPreset("today")}
                  title="Kembali ke Hari Ini"
                  className="min-h-[44px]"
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" />
                  Hari Ini
                </Button>
              )}
            </form>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800 px-3 py-1 text-xs font-medium text-zinc-600 dark:text-slate-300">
              {isFilteringHistory ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                  Memuat...
                </>
              ) : (
                <>
                  Periode:{" "}
                  <strong className="text-zinc-900 dark:text-slate-100">
                    {initialData.historyFilter.label}
                  </strong>{" "}
                  ({displayedOrders.length} order)
                </>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Grid Utama: Daftar Order & Detail + Aksi Pembayaran */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Daftar Kartu Order: Penuh saat tab Riwayat (klik buka pop-up), 5 kolom di desktop saat Menunggu Pembayaran */}
        <div
          className={
            activeTab === "history"
              ? "lg:col-span-12"
              : "space-y-3 lg:col-span-5"
          }
        >
          {displayedOrders.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-zinc-500 dark:text-slate-400">
                {activeTab === "pending"
                  ? "Belum ada order yang menunggu pembayaran saat ini."
                  : `Belum ada riwayat order pada periode ${initialData.historyFilter.label}.`}
              </CardContent>
            </Card>
          ) : (
            <div
              className={
                activeTab === "history"
                  ? "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
                  : "space-y-3"
              }
            >
              {displayedOrders.map((ord) => {
                const isSelected = selectedOrder?.id === ord.id;
                const isOpenBill = ord.isOpenBill;
                const isQrisClaimed =
                  !isOpenBill &&
                  ord.status === "pending" &&
                  Boolean(ord.customerClaimedPaidAt);
                const openedByOthers = otherCashiersByOrder[ord.id] ?? [];

                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => {
                      selectOrder(ord);
                      setShowDetailModal(true);
                    }}
                    className={`w-full rounded-xl border p-3.5 sm:p-4 text-left transition-all cursor-pointer ${
                      isOpenBill
                        ? isSelected
                          ? "border-2 border-emerald-700 bg-emerald-100/90 shadow-sm ring-2 ring-emerald-500/30 dark:border-emerald-400 dark:bg-emerald-950/80"
                          : "border-2 border-emerald-500 bg-emerald-50/80 hover:bg-emerald-100/70 dark:border-emerald-600 dark:bg-emerald-950/45 dark:hover:bg-emerald-950/65"
                        : isSelected
                          ? "border-2 border-zinc-900 bg-zinc-50 shadow-sm dark:border-sky-500 dark:bg-slate-800/80"
                          : isQrisClaimed
                            ? "border-2 border-sky-500 bg-sky-50/75 hover:bg-sky-50 dark:border-sky-500 dark:bg-sky-950/45 dark:hover:bg-sky-950/65"
                            : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                    }`}
                  >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base font-bold text-zinc-900 dark:text-slate-100">
                          {ord.tableName}
                        </span>
                        {isOpenBill && (
                          <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">
                            OPEN BILL
                          </Badge>
                        )}
                        {ord.isEntertain && (
                          <Badge className="bg-purple-700 text-white hover:bg-purple-700">
                            ENTERTAIN
                          </Badge>
                        )}
                        <Badge variant="outline" className="font-mono">
                          #{ord.orderNo}
                        </Badge>
                        <Badge variant={STATUS_VARIANTS[ord.status]}>
                          {STATUS_LABELS[ord.status]}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-slate-400">
                        Masuk pukul {formatTimeWIB(ord.createdAt)} •{" "}
                        {ord.items.reduce((acc, i) => acc + i.qty, 0)} item •{" "}
                        {isOpenBill
                          ? "Open Bill (Kasir)"
                          : ord.source === "customer_qr"
                            ? "Scan QR Meja"
                            : "Input Kasir"}
                      </p>
                      {isOpenBill && ord.status === "pending" && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                          Kitchen:{" "}
                          {getOpenBillKitchenStatusLabel(
                            ord.openBillKitchenStatus
                          )}
                        </p>
                      )}
                      {!isOpenBill &&
                        ord.status === "pending" &&
                        ord.expiresAt && (
                          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                            <span>Batas waktu:</span>
                            <CashierOrderExpiryBadge
                              expiresAtIso={ord.expiresAt}
                              compact
                            />
                          </div>
                        )}
                    </div>
                    <div className="text-right">
                      <p className="text-base font-extrabold text-zinc-900 dark:text-slate-100">
                        {formatRupiah(ord.total)}
                      </p>
                      <span className="text-xs font-medium text-zinc-600 dark:text-slate-400">
                        {ord.isEntertain
                          ? "Entertain (Non-Kas)"
                          : ord.status === "pending"
                            ? isOpenBill
                              ? "Bayar Nanti (Open Bill)"
                              : ord.paymentChoice === "qris"
                                ? "Metode: QRIS Meja"
                                : "Metode: Tunai"
                            : ord.payment?.method === "split"
                              ? "Dibayar: Split (Tunai+QRIS)"
                              : ord.payment?.method === "qris"
                                ? "Dibayar: QRIS"
                                : "Dibayar: Tunai"}
                      </span>
                    </div>
                  </div>

                  {/* Badge Notifikasi Pelanggan Sudah Bayar QRIS */}
                  {isQrisClaimed && (
                    <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-sky-400 dark:border-sky-700 bg-sky-100 dark:bg-sky-950/60 px-3 py-1.5 text-xs font-semibold text-sky-950 dark:text-sky-200">
                      <Bell className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-400" />
                      <span>
                        {ord.tableName} • Pelanggan Konfirmasi Sudah Bayar QRIS
                        • Cek Mutasi {formatRupiah(ord.total)}
                      </span>
                    </div>
                  )}

                  {/* Indikator dibuka kasir lain (Presence) */}
                  {openedByOthers.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 rounded-md bg-amber-100 dark:bg-amber-950/60 px-2.5 py-1 text-xs font-medium text-amber-900 dark:text-amber-200">
                      <Eye className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                      <span>Sedang dibuka oleh: {openedByOthers.join(", ")}</span>
                    </div>
                  )}
                </button>
              );
            })}
            </div>
          )}
        </div>

        {/* Detail Order & Panel Tindakan Kasir:
            - Tab Riwayat: Pop-Up Modal di semua ukuran layar saat kartu order diklik
            - Tab Menunggu Pembayaran: Split-pane 7 kolom di desktop (lg+), Pop-Up Modal di tablet kecil/HP (<lg) */}
        <div
          className={
            showDetailModal && selectedOrder
              ? activeTab === "history"
                ? "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-2.5 sm:p-4 backdrop-blur-xs"
                : "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-2.5 sm:p-4 backdrop-blur-xs lg:static lg:inset-auto lg:z-auto lg:block lg:bg-transparent lg:p-0 lg:backdrop-blur-none lg:col-span-7"
              : activeTab === "pending"
                ? "hidden lg:block lg:col-span-7"
                : "hidden"
          }
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) {
              setShowDetailModal(false);
            }
          }}
        >
          <div
            className={
              showDetailModal && selectedOrder
                ? activeTab === "history"
                  ? "relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl"
                  : "relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl lg:max-h-none lg:max-w-none lg:overflow-visible lg:rounded-none lg:shadow-none"
                : ""
            }
            onClick={(e) => e.stopPropagation()}
          >
            {!selectedOrder ? (
              <Card>
                <CardContent className="py-16 text-center text-sm text-zinc-500 dark:text-slate-400">
                  Pilih salah satu order di sebelah kiri untuk memproses
                  pembayaran, revisi item, diskon, atau cetak struk.
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader className="border-b border-zinc-100 dark:border-slate-800 pb-4">
                <div className="flex flex-col gap-3">
                  <div className="w-full min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-lg sm:text-xl">
                          {selectedOrder.tableName} — #{selectedOrder.orderNo}
                        </CardTitle>
                        {selectedOrder.isOpenBill && (
                          <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">
                            OPEN BILL
                          </Badge>
                        )}
                        {selectedOrder.isEntertain && (
                          <Badge className="bg-purple-700 text-white hover:bg-purple-700">
                            ENTERTAIN
                          </Badge>
                        )}
                        <Badge variant={STATUS_VARIANTS[selectedOrder.status]}>
                          {STATUS_LABELS[selectedOrder.status]}
                        </Badge>
                        {!selectedOrder.isOpenBill &&
                          selectedOrder.status === "pending" &&
                          selectedOrder.expiresAt && (
                            <CashierOrderExpiryBadge
                              expiresAtIso={selectedOrder.expiresAt}
                            />
                          )}
                      </div>
                      {showDetailModal && (
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => setShowDetailModal(false)}
                          aria-label="Tutup Pop-up Detail Order"
                          className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer ${
                            activeTab === "pending" ? "lg:hidden" : ""
                          }`}
                        >
                          <X className="h-5 w-5" />
                        </button>
                      )}
                    </div>
                    <CardDescription className="mt-1">
                      Dibuat: {formatDateTimeWIB(selectedOrder.createdAt)} •
                      Versi Data: v{selectedOrder.version}
                      {selectedOrder.isOpenBill &&
                        selectedOrder.status === "pending" && (
                          <>
                            {" "}
                            •{" "}
                            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                              {getOpenBillKitchenStatusLabel(
                                selectedOrder.openBillKitchenStatus
                              )}
                            </span>
                          </>
                        )}
                    </CardDescription>
                  </div>

                  {/* Tombol Navigasi Mode Aksi */}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedOrder.status === "pending" && (
                      <>
                        {selectedOrder.isOpenBill && (
                          <Link
                            href={`/order-manual?openBillId=${encodeURIComponent(selectedOrder.id)}`}
                          >
                            <Button
                              type="button"
                              size="sm"
                              className="bg-emerald-700 text-white hover:bg-emerald-800"
                            >
                              <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                              Tambah Pesanan
                            </Button>
                          </Link>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            actionMode === "payment" ? "default" : "outline"
                          }
                          onClick={() => setActionMode("payment")}
                        >
                          Pembayaran
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            actionMode === "revision" ? "default" : "outline"
                          }
                          onClick={() => {
                            setDraftItems(
                              selectedOrder.items.map((i) => ({
                                productId: i.productId,
                                productName: i.productName,
                                unitPrice: i.unitPrice,
                                qty: i.qty,
                                note: i.note ?? "",
                              }))
                            );
                            setActionMode("revision");
                          }}
                        >
                          Revisi Item
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            actionMode === "discount" ? "default" : "outline"
                          }
                          onClick={() => setActionMode("discount")}
                        >
                          Diskon
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            actionMode === "entertain" ? "default" : "outline"
                          }
                          onClick={() => setActionMode("entertain")}
                          className={
                            actionMode === "entertain"
                              ? "bg-purple-700 text-white hover:bg-purple-800"
                              : "border-purple-300 text-purple-800 hover:bg-purple-50 dark:border-purple-700 dark:text-purple-300 dark:hover:bg-purple-950/50"
                          }
                        >
                          <Gift className="mr-1.5 h-3.5 w-3.5" />
                          Entertain
                        </Button>
                      </>
                    )}

                    {(selectedOrder.status === "pending" ||
                      selectedOrder.status === "paid" ||
                      selectedOrder.status === "ready") && (
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          actionMode === "rebill" ? "default" : "outline"
                        }
                        onClick={() => {
                          setDraftItems(
                            selectedOrder.items.map((i) => ({
                              productId: i.productId,
                              productName: i.productName,
                              unitPrice: i.unitPrice,
                              qty: i.qty,
                              note: i.note ?? "",
                            }))
                          );
                          setOutOfStockProductIds([]);
                          setRebillAlreadyPaid(
                            selectedOrder.status === "paid" ||
                              selectedOrder.status === "ready" ||
                              Boolean(selectedOrder.customerClaimedPaidAt)
                          );
                          setRebillReason("Menu habis di outlet");
                          setActionMode("rebill");
                        }}
                      >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        Rebilling / Menu Habis
                      </Button>
                    )}

                    {selectedOrder.status !== "cancelled" &&
                      selectedOrder.status !== "expired" && (
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            actionMode === "cancel"
                              ? "destructive"
                              : "outline"
                          }
                          onClick={() => {
                            setCancelScope("full");
                            setVoidItemQtys({});
                            setActionMode("cancel");
                          }}
                        >
                          {selectedOrder.status === "pending"
                            ? "Batalkan Order"
                            : "Batalkan / Void Item"}
                        </Button>
                      )}

                    {selectedOrder.isOpenBill &&
                      selectedOrder.status === "pending" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPrintDialogTarget({
                              orderId: selectedOrder.id,
                              orderNo: selectedOrder.orderNo,
                              isOpenBill: true,
                            })
                          }
                          className="border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                        >
                          <Printer className="mr-1.5 h-3.5 w-3.5" />
                          Cetak Tiket Station
                        </Button>
                      )}

                    {activeTab === "history" &&
                      selectedOrder.status !== "pending" &&
                      selectedOrder.status !== "expired" && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canReopenOrderToOpenBill({
                            status: selectedOrder.status,
                            isEntertain: selectedOrder.isEntertain,
                          }) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isSubmitting}
                              onClick={() => {
                                setReopenOpenBillReason(
                                  "Penyesuaian / Split Pembayaran (Tunai + QRIS)"
                                );
                                setShowReopenOpenBillModal(true);
                              }}
                              className="border-emerald-600 font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                            >
                              <ReceiptText className="mr-1.5 h-4 w-4" />
                              Open Bill
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            onClick={() =>
                              setPrintDialogTarget({
                                orderId: selectedOrder.id,
                                orderNo: selectedOrder.orderNo,
                                isOpenBill: false,
                              })
                            }
                          >
                            <Printer className="mr-1.5 h-4 w-4" />
                            Cetak Struk / Station
                          </Button>
                          <Link href={`/struk/${selectedOrder.id}`}>
                            <Button type="button" size="sm" variant="secondary">
                              Lihat Struk
                            </Button>
                          </Link>
                        </div>
                      )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-4">
                {/* Daftar Item Pesanan Saat Ini */}
                {actionMode !== "revision" && (
                  <div className="rounded-xl border border-zinc-200 dark:border-slate-800 bg-zinc-50/60 dark:bg-slate-800/50 p-3.5">
                    <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
                      Rincian Item Pesanan
                    </h3>
                    <div className="divide-y divide-zinc-200/70 dark:divide-slate-700/70">
                      {selectedOrder.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 py-2 text-sm"
                        >
                          <div>
                            <span className="font-semibold text-zinc-900 dark:text-slate-100">
                              {item.qty}x {item.productName}
                            </span>
                            <span className="ml-2 text-xs text-zinc-500 dark:text-slate-400">
                              (@ {formatRupiah(item.unitPrice)})
                            </span>
                            {item.note && (
                              <p className="text-xs italic text-zinc-600 dark:text-slate-400">
                                Catatan: &ldquo;{item.note}&rdquo;
                              </p>
                            )}
                          </div>
                          <span className="font-semibold text-zinc-900 dark:text-slate-100">
                            {formatRupiah(item.lineTotal)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Ringkasan Angka Tagihan */}
                    <div className="mt-3 space-y-1 border-t border-zinc-200 dark:border-slate-700 pt-3 text-sm">
                      <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                        <span>Subtotal</span>
                        <span>{formatRupiah(selectedOrder.subtotal)}</span>
                      </div>
                      {selectedOrder.discount > 0 && (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                          <span>
                            Diskon{" "}
                            {selectedOrder.discountReason
                              ? `(${selectedOrder.discountReason})`
                              : ""}
                          </span>
                          <span>- {formatRupiah(selectedOrder.discount)}</span>
                        </div>
                      )}
                      {selectedOrder.serviceAmount > 0 && (
                        <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                          <span>
                            {selectedOrder.serviceRate !== null
                              ? `Service Charge (${selectedOrder.serviceRate}%)`
                              : "Biaya Pelayanan Takeaway"}
                          </span>
                          <span>
                            {formatRupiah(selectedOrder.serviceAmount)}
                          </span>
                        </div>
                      )}
                      {selectedOrder.taxAmount > 0 && (
                        <div className="flex justify-between text-zinc-600 dark:text-slate-400">
                          <span>
                            Pajak Restoran ({selectedOrder.taxRate ?? 0}%
                            {selectedOrder.priceIncludesTax
                              ? " • Termasuk"
                              : ""}
                            )
                          </span>
                          <span>{formatRupiah(selectedOrder.taxAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-zinc-200 dark:border-slate-700 pt-2 text-base font-extrabold text-zinc-900 dark:text-slate-100">
                        <span>Total Tagihan</span>
                        <span>{formatRupiah(selectedOrder.total)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* PANEL 1: PEMBAYARAN (Model terpadu seperti POS / Order Manual) */}
                {selectedOrder.status === "pending" &&
                  actionMode === "payment" && (
                    <div className="space-y-3">
                      <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
                            Metode Pembayaran
                          </span>
                          <Badge
                            variant={
                              selectedOrder.customerClaimedPaidAt
                                ? "success"
                                : "outline"
                            }
                          >
                            {selectedOrder.customerClaimedPaidAt
                              ? `Pelanggan Klik "Saya Sudah Bayar" (${formatTimeWIB(selectedOrder.customerClaimedPaidAt)})`
                              : `Pilihan Awal: ${
                                  selectedOrder.paymentChoice === "qris"
                                    ? "QRIS di Meja"
                                    : "Tunai di Kasir"
                                }`}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <Button
                            type="button"
                            className="min-h-[44px]"
                            variant={
                              selectedPayMethod === "cash"
                                ? "default"
                                : "outline"
                            }
                            onClick={() => setSelectedPayMethod("cash")}
                          >
                            <Banknote className="mr-1.5 h-4 w-4" />
                            Tunai
                          </Button>
                          <Button
                            type="button"
                            className="min-h-[44px]"
                            variant={
                              selectedPayMethod === "qris"
                                ? "default"
                                : "outline"
                            }
                            onClick={() => setSelectedPayMethod("qris")}
                          >
                            <QrCode className="mr-1.5 h-4 w-4" />
                            QRIS di Meja
                          </Button>
                          <Button
                            type="button"
                            className="min-h-[44px]"
                            variant={
                              selectedPayMethod === "split"
                                ? "default"
                                : "outline"
                            }
                            onClick={() => {
                              const halfCash = Math.floor(
                                selectedOrder.total / 2
                              );
                              const remQris = selectedOrder.total - halfCash;
                              setSplitCashInput(String(halfCash));
                              setSplitQrisInput(String(remQris));
                              setCashReceivedInput(String(halfCash));
                              setSelectedPayMethod("split");
                            }}
                          >
                            Split (Tunai+QRIS)
                          </Button>
                        </div>

                        {selectedPayMethod === "cash" && (
                          <div className="space-y-2.5 pt-1">
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setCashReceivedInput(
                                    String(selectedOrder.total)
                                  )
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
                                  onClick={() =>
                                    setCashReceivedInput(String(preset))
                                  }
                                >
                                  {formatRupiah(preset)}
                                </Button>
                              ))}
                            </div>

                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-slate-300">
                                  Uang Diterima (Rp)
                                </label>
                                <Input
                                  type="number"
                                  min={0}
                                  step={500}
                                  value={cashReceivedInput}
                                  placeholder={String(selectedOrder.total)}
                                  onChange={(e) =>
                                    setCashReceivedInput(e.target.value)
                                  }
                                />
                              </div>
                              <div className="flex flex-col justify-center rounded-lg border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/70 px-3 py-1.5">
                                <span className="text-[11px] text-zinc-500 dark:text-slate-400">
                                  {cashShortfall > 0 ? "Kurang" : "Kembalian"}
                                </span>
                                <span
                                  className={`text-base font-extrabold ${
                                    cashShortfall > 0
                                      ? "text-red-600 dark:text-red-400"
                                      : "text-emerald-700 dark:text-emerald-400"
                                  }`}
                                >
                                  {cashShortfall > 0
                                    ? `- ${formatRupiah(cashShortfall)}`
                                    : formatRupiah(cashChangePreview)}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        {selectedPayMethod === "qris" && (
                          <div
                            className={`space-y-3 rounded-xl border p-3.5 text-center ${
                              selectedOrder.customerClaimedPaidAt
                                ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/30"
                                : "border-sky-200 bg-sky-50/60 dark:border-sky-800 dark:bg-sky-950/30"
                            }`}
                          >
                            <div className="space-y-0.5">
                              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                                QRIS{" "}
                                {selectedOrder.tableName} &bull;{" "}
                                {initialData.outlet.qrisMerchantName ||
                                  initialData.outlet.name}
                              </p>
                              <p className="text-xs font-semibold text-sky-900 dark:text-sky-300">
                                Cocokkan mutasi masuk sebesar{" "}
                                <strong>
                                  {formatRupiah(selectedOrder.total)}
                                </strong>{" "}
                                (nominal murni tanpa angka unik).
                              </p>
                            </div>

                            <div className="mx-auto flex w-fit items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
                              {qrisPopupSvgMarkup === null ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={(
                                    initialData.outlet.qrisRawPayload ?? ""
                                  ).trim()}
                                  alt="QRIS Toko"
                                  className="h-40 w-40 object-contain"
                                />
                              ) : (
                                <div
                                  className="h-40 w-40"
                                  dangerouslySetInnerHTML={{
                                    __html: qrisPopupSvgMarkup,
                                  }}
                                />
                              )}
                            </div>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isSubmitting}
                              onClick={() => setShowQrisPopup(true)}
                              className="w-full border-sky-300 bg-white font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-950/60"
                            >
                              <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
                              Tampilkan Popup QRIS Layar Penuh
                            </Button>
                          </div>
                        )}
                        {selectedPayMethod === "split" && (
                          <div className="space-y-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 p-3">
                            <p className="text-xs font-bold text-sky-900 dark:text-sky-200">
                              Split Pembayaran dalam 1 Bill (Total{" "}
                              {formatRupiah(selectedOrder.total)})
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-slate-300">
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
                                      String(Math.max(0, selectedOrder.total - num))
                                    );
                                    setCashReceivedInput(raw);
                                  }}
                                  className="min-h-11 bg-white dark:bg-slate-900"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-slate-300">
                                  Porsi QRIS (Rp)
                                </label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={splitQrisInput}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const num = Number(raw.replace(/[^\d]/g, "") || 0);
                                    const cashRem = Math.max(0, selectedOrder.total - num);
                                    setSplitQrisInput(raw);
                                    setSplitCashInput(String(cashRem));
                                    setCashReceivedInput(String(cashRem));
                                  }}
                                  className="min-h-11 bg-white dark:bg-slate-900"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-slate-300">
                                  Uang Tunai Diterima (Rp)
                                </label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={cashReceivedInput}
                                  onChange={(e) =>
                                    setCashReceivedInput(e.target.value)
                                  }
                                  className="min-h-11 bg-white dark:bg-slate-900"
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span
                                className={
                                  parsedSplitCash + parsedSplitQris ===
                                    selectedOrder.total &&
                                  parsedSplitCash > 0 &&
                                  parsedSplitQris > 0
                                    ? "font-bold text-emerald-700"
                                    : "font-bold text-rose-600"
                                }
                              >
                                Gabungan: {formatRupiah(parsedSplitCash + parsedSplitQris)} /{" "}
                                {formatRupiah(selectedOrder.total)}
                              </span>
                              <span className="font-bold text-slate-700 dark:text-slate-200">
                                Kembalian Tunai: {formatRupiah(splitChangePreview)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {selectedPayMethod === "qris" ? (
                        <Button
                          type="button"
                          disabled={isSubmitting}
                          onClick={handleVerifyQrisPayment}
                          className="h-auto min-h-12 w-full whitespace-normal bg-emerald-700 px-4 py-2.5 text-center text-sm font-bold leading-snug text-white hover:bg-emerald-800 sm:text-base"
                        >
                          <CheckCircle2 className="mr-2 h-5 w-5 shrink-0" />
                          <span>
                            {isSubmitting
                              ? "Memproses Pembayaran..."
                              : `Pembayaran Sesuai — Terima QRIS (${selectedOrder.tableName} • ${formatRupiah(selectedOrder.total)})`}
                          </span>
                        </Button>
                      ) : selectedPayMethod === "split" ? (
                        <Button
                          type="button"
                          disabled={isSubmitting || splitInvalid}
                          onClick={handleAcceptSplitPayment}
                          className="h-auto min-h-12 w-full whitespace-normal bg-emerald-700 px-4 py-2.5 text-center text-sm font-bold leading-snug text-white hover:bg-emerald-800 sm:text-base"
                        >
                          <CheckCircle2 className="mr-2 h-5 w-5 shrink-0" />
                          <span>
                            {isSubmitting
                              ? "Memproses Split..."
                              : `Terima Split Pembayaran (Tunai ${formatRupiah(parsedSplitCash)} + QRIS ${formatRupiah(parsedSplitQris)})`}
                          </span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          disabled={isSubmitting || cashShortfall > 0}
                          onClick={handleAcceptCashPayment}
                          className="h-auto min-h-12 w-full whitespace-normal bg-emerald-700 px-4 py-2.5 text-center text-sm font-bold leading-snug text-white hover:bg-emerald-800 sm:text-base"
                        >
                          <CheckCircle2 className="mr-2 h-5 w-5 shrink-0" />
                          <span>
                            {isSubmitting
                              ? "Memproses Pembayaran..."
                              : `Terima Pembayaran Tunai (${formatRupiah(selectedOrder.total)})`}
                          </span>
                        </Button>
                      )}

                      {!selectedOrder.isOpenBill && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isSubmitting}
                          onClick={handleConvertToOpenBill}
                          className="h-auto min-h-12 w-full whitespace-normal border-2 border-emerald-600 px-4 py-2.5 text-center text-sm font-bold leading-snug text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-300 dark:hover:bg-emerald-950/50 sm:text-base"
                        >
                          <ReceiptText className="mr-2 h-5 w-5 shrink-0" />
                          <span>
                            {isSubmitting
                              ? "Memproses Open Bill..."
                              : `Open Bill — Bayar Nanti (${formatRupiah(selectedOrder.total)})`}
                          </span>
                        </Button>
                      )}
                    </div>
                  )}

                {/* PANEL 2: REVISI ITEM ORDER (Hanya saat PENDING) */}
                {selectedOrder.status === "pending" &&
                  actionMode === "revision" && (
                    <div className="space-y-4 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div>
                        <h4 className="text-sm font-bold text-zinc-900 dark:text-slate-100">
                          Revisi Item Pesanan (Sebelum Dibayar)
                        </h4>
                        <p className="text-xs text-zinc-600 dark:text-slate-400">
                          Ubah jumlah, hapus item, atau tambah produk. Kondisi
                          sebelum &amp; sesudah revisi tercatat otomatis di
                          Jejak Audit.
                        </p>
                      </div>

                      <div className="divide-y divide-zinc-200 dark:divide-slate-800 rounded-lg border border-zinc-200 dark:border-slate-800">
                        {draftItems.map((item, idx) => (
                          <div
                            key={`${item.productId}-${idx}`}
                            className="space-y-2 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-zinc-900 dark:text-slate-100">
                                  {item.productName}
                                </p>
                                <p className="text-xs text-zinc-500 dark:text-slate-400">
                                  {formatRupiah(item.unitPrice)} / porsi
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleUpdateDraftQty(idx, -1)}
                                >
                                  -
                                </Button>
                                <span className="w-8 text-center text-sm font-bold">
                                  {item.qty}
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleUpdateDraftQty(idx, 1)}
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
                                setDraftItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, note: val } : row
                                  )
                                );
                              }}
                            />
                          </div>
                        ))}
                      </div>

                      {/* Tambah Produk ke Order */}
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Pilih produk tambahan"
                          value={addProductId}
                          onChange={(e) => setAddProductId(e.target.value)}
                          className="h-11 flex-1 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-zinc-900 dark:text-slate-100"
                        >
                          {initialData.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} — {formatRupiah(p.price)}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={handleAddProductToDraft}
                        >
                          + Tambah Produk
                        </Button>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-slate-300">
                          Alasan Revisi (Wajib)
                        </label>
                        <Input
                          type="text"
                          placeholder="Contoh: Pelanggan minta ganti ukuran / kurangi 1 porsi"
                          value={revisionReason}
                          onChange={(e) => setRevisionReason(e.target.value)}
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setActionMode("payment")}
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          disabled={
                            isSubmitting ||
                            draftItems.length === 0 ||
                            revisionReason.trim().length < 3
                          }
                          onClick={handleSaveRevision}
                        >
                          Simpan Revisi Order
                        </Button>
                      </div>
                    </div>
                  )}

                {/* PANEL 2B: MEKANISME REBILLING / MENU HABIS */}
                {actionMode === "rebill" && (
                  <div className="space-y-4 rounded-xl border-2 border-sky-300 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/30 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Mekanisme Rebilling &amp; Penanganan Menu Habis
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        Gunakan fitur ini ketika pelanggan sudah memesan
                        (termasuk sudah transfer QRIS), tetapi menu yang dipesan
                        ternyata <strong>Habis</strong>. Anda dapat langsung
                        menandai menu tersebut habis, lalu memilih{" "}
                        <strong>Ganti Menu (Rebilling)</strong> dengan hitungan
                        selisih uang otomatis, atau{" "}
                        <strong>Batalkan &amp; Kembalikan Uang</strong>.
                      </p>
                    </div>

                    {/* Langkah 1: Tandai Menu yang Habis */}
                    <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2">
                      <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                        1. Centang Menu yang Habis (Otomatis Nonaktif di Buku
                        Menu Pelanggan):
                      </p>
                      <div className="space-y-1.5">
                        {selectedOrder.items.map((item) => {
                          const isChecked = outOfStockProductIds.includes(
                            item.productId
                          );
                          return (
                            <label
                              key={item.id}
                              className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                            >
                              <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setOutOfStockProductIds((prev) =>
                                      checked
                                        ? [...prev, item.productId]
                                        : prev.filter(
                                            (id) => id !== item.productId
                                          )
                                    );
                                    if (checked) {
                                      setDraftItems((prev) =>
                                        prev.filter(
                                          (d) => d.productId !== item.productId
                                        )
                                      );
                                    }
                                  }}
                                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600"
                                />
                                {item.qty}x {item.productName} (
                                {formatRupiah(item.unitPrice)})
                              </span>
                              <Badge
                                variant={isChecked ? "destructive" : "outline"}
                              >
                                {isChecked
                                  ? "Ditandai Habis & Dihapus dari Order"
                                  : "Tersedia"}
                              </Badge>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Langkah 2: Daftar Item Pengganti untuk Rebilling */}
                    <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        2. Daftar Menu Pengganti (Jika Pelanggan Ingin Tukar
                        Pesanan):
                      </p>
                      {draftItems.length === 0 ? (
                        <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                          Semua item dihapus. Tambahkan menu pengganti di bawah,
                          atau klik{" "}
                          <strong>Batal Penuh (Info Menu Habis)</strong> jika
                          pelanggan tidak jadi memesan.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                          {draftItems.map((item, idx) => (
                            <div
                              key={`${item.productId}-${idx}`}
                              className="flex items-center justify-between gap-2 p-2.5"
                            >
                              <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {item.productName}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {formatRupiah(item.unitPrice)} / porsi
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleUpdateDraftQty(idx, -1)}
                                >
                                  -
                                </Button>
                                <span className="w-8 text-center text-sm font-bold">
                                  {item.qty}
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleUpdateDraftQty(idx, 1)}
                                >
                                  +
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          aria-label="Pilih menu pengganti"
                          value={addProductId}
                          onChange={(e) => setAddProductId(e.target.value)}
                          className="h-10 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                        >
                          {initialData.products
                            .filter(
                              (p) => !outOfStockProductIds.includes(p.id)
                            )
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {formatRupiah(p.price)}
                              </option>
                            ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={handleAddProductToDraft}
                        >
                          + Tambah Menu Pengganti
                        </Button>
                      </div>
                    </div>

                    {/* Langkah 3: Kalkulator Selisih Uang Rebilling Otomatis */}
                    {(() => {
                      const newDraftSubtotal = draftItems.reduce(
                        (s, i) => s + i.unitPrice * i.qty,
                        0
                      );
                      const initialPaidAmt =
                        selectedOrder.status === "paid" ||
                        selectedOrder.status === "ready" ||
                        rebillAlreadyPaid
                          ? selectedOrder.total
                          : 0;
                      const diff = newDraftSubtotal - initialPaidAmt;

                      return (
                        <div className="rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              3. Perhitungan Uang &amp; Selisih Rebilling:
                            </span>
                            {selectedOrder.status === "pending" && (
                              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                                <input
                                  type="checkbox"
                                  checked={rebillAlreadyPaid}
                                  onChange={(e) =>
                                    setRebillAlreadyPaid(e.target.checked)
                                  }
                                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600"
                                />
                                Pelanggan Sudah Transfer QRIS Awal (
                                {formatRupiah(selectedOrder.total)})
                              </label>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                            <div className="rounded-md bg-slate-50 dark:bg-slate-800/70 p-2.5">
                              <span className="block text-slate-500 dark:text-slate-400">
                                Uang Sudah Masuk
                              </span>
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                {formatRupiah(initialPaidAmt)}
                              </span>
                            </div>
                            <div className="rounded-md bg-slate-50 dark:bg-slate-800/70 p-2.5">
                              <span className="block text-slate-500 dark:text-slate-400">
                                Total Menu Pengganti
                              </span>
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                {formatRupiah(newDraftSubtotal)}
                              </span>
                            </div>
                            <div
                              className={`rounded-md p-2.5 ${
                                diff === 0
                                  ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                                  : diff < 0
                                    ? "bg-amber-50 text-amber-950 dark:bg-amber-950/50 dark:text-amber-200"
                                    : "bg-sky-50 text-sky-950 dark:bg-sky-950/50 dark:text-sky-200"
                              }`}
                            >
                              <span className="block font-medium">
                                {diff === 0
                                  ? "Selisih Pas"
                                  : diff < 0
                                    ? "Kembalian Kasir ke Pelanggan"
                                    : "Pelanggan Tambah Bayar"}
                              </span>
                              <span className="text-sm font-extrabold">
                                {diff === 0
                                  ? "Rp 0 (Harga Sama)"
                                  : formatRupiah(Math.abs(diff))}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Catatan / Alasan Rebilling
                      </label>
                      <Input
                        type="text"
                        value={rebillReason}
                        onChange={(e) => setRebillReason(e.target.value)}
                        placeholder="Contoh: Menu habis — ditukar pelanggan ke menu pengganti"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isSubmitting}
                        onClick={handleCancelBecauseOutOfStock}
                      >
                        Batal Penuh (Info Menu Habis &amp; Kembalikan Uang)
                      </Button>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setActionMode("payment")}
                        >
                          Tutup
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            isSubmitting ||
                            draftItems.length === 0 ||
                            rebillReason.trim().length < 3
                          }
                          onClick={handleRebillOrder}
                        >
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                          Proses Rebilling &amp; Masuk Kitchen
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* PANEL 3: DISKON ORDER (Hanya saat PENDING) */}
                {selectedOrder.status === "pending" &&
                  actionMode === "discount" && (
                    <div className="space-y-4 rounded-xl border border-zinc-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <div>
                        <h4 className="text-sm font-bold text-zinc-900 dark:text-slate-100">
                          Pengaturan Diskon Order
                        </h4>
                        <p className="text-xs text-zinc-600 dark:text-slate-400">
                          Setiap pemberian diskon wajib disertai alasan dan
                          dicatat di Jejak Audit.
                          {initialData.outlet.maxCashierDiscountPercent !==
                            null &&
                            ` Batas diskon Kasir: maks ${initialData.outlet.maxCashierDiscountPercent}%.`}
                          {initialData.outlet.maxCashierDiscountAmount !==
                            null &&
                            ` Maks ${formatRupiah(initialData.outlet.maxCashierDiscountAmount)}.`}
                        </p>
                      </div>

                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            discountType === "amount" ? "default" : "outline"
                          }
                          onClick={() => setDiscountType("amount")}
                        >
                          Nominal Rupiah (Rp)
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            discountType === "percent" ? "default" : "outline"
                          }
                          onClick={() => setDiscountType("percent")}
                        >
                          Persentase (%)
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-slate-300">
                            {discountType === "amount"
                              ? "Nominal Diskon (Rp)"
                              : "Persentase Diskon (%)"}
                          </label>
                          <Input
                            type="number"
                            min={0}
                            value={discountValueInput}
                            onChange={(e) =>
                              setDiscountValueInput(e.target.value)
                            }
                            placeholder={
                              discountType === "amount" ? "10000" : "10"
                            }
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-slate-300">
                            Alasan Diskon (Wajib)
                          </label>
                          <Input
                            type="text"
                            value={discountReason}
                            onChange={(e) => setDiscountReason(e.target.value)}
                            placeholder="Contoh: Promo Member / Kompensasi"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap justify-between gap-2">
                        {selectedOrder.discount > 0 ? (
                          <Button
                            type="button"
                            variant="destructive"
                            disabled={isSubmitting}
                            onClick={() => handleApplyDiscount(true)}
                          >
                            Hapus Diskon Saat Ini
                          </Button>
                        ) : (
                          <span />
                        )}
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setActionMode("payment")}
                          >
                            Batal
                          </Button>
                          <Button
                            type="button"
                            disabled={
                              isSubmitting || discountReason.trim().length < 3
                            }
                            onClick={() => handleApplyDiscount(false)}
                          >
                            Terapkan Diskon
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                {/* PANEL 3B: TANDAI SEBAGAI ENTERTAIN (MENU GRATIS) */}
                {selectedOrder.status === "pending" &&
                  actionMode === "entertain" && (
                    <div className="space-y-4 rounded-xl border-2 border-purple-300 dark:border-purple-800 bg-purple-50/60 dark:bg-purple-950/30 p-4">
                      <div>
                        <h4 className="flex items-center gap-1.5 text-sm font-bold text-purple-950 dark:text-purple-200">
                          <Gift className="h-4 w-4 text-purple-700 dark:text-purple-300" />
                          Tandai Order sebagai Entertain (Menu Gratis)
                        </h4>
                        <p className="mt-0.5 text-xs text-purple-900 dark:text-purple-300">
                          Nominal tagihan tetap tercatat (
                          <strong>{formatRupiah(selectedOrder.total)}</strong>),
                          stok bahan baku (BOM) tetap terpotong dan masuk ke
                          Layar Dapur, namun tidak dihitung sebagai uang tunai
                          laci atau QRIS.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-purple-950 dark:text-purple-200">
                          Alasan / Penerima Entertain (Wajib, min. 3 karakter)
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

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setActionMode("payment")}
                          className="min-h-11"
                        >
                          Kembali
                        </Button>
                        <Button
                          type="button"
                          disabled={
                            isSubmitting || entertainReason.trim().length < 3
                          }
                          onClick={handleMarkEntertain}
                          className="min-h-11 bg-purple-700 font-bold text-white hover:bg-purple-800"
                        >
                          <Gift className="mr-1.5 h-4 w-4" />
                          Konfirmasi Entertain
                        </Button>
                      </div>
                    </div>
                  )}

                {/* PANEL 4: PEMBATALAN ORDER & VOID PER ITEM */}
                {actionMode === "cancel" && (() => {
                  const isPaidLikeOrder =
                    selectedOrder.status === "paid" ||
                    selectedOrder.status === "ready" ||
                    selectedOrder.status === "served";
                  const selectedVoidQtyTotal = selectedOrder.items.reduce(
                    (sum, it) =>
                      sum + Math.min(it.qty, Math.max(0, voidItemQtys[it.id] ?? 0)),
                    0
                  );
                  const totalOrderItemQty = selectedOrder.items.reduce(
                    (sum, it) => sum + it.qty,
                    0
                  );
                  const isVoidingAllItems =
                    selectedVoidQtyTotal > 0 &&
                    selectedVoidQtyTotal >= totalOrderItemQty;
                  const estimatedPartialRefund = selectedOrder.items.reduce(
                    (sum, it) => {
                      const q = Math.min(
                        it.qty,
                        Math.max(0, voidItemQtys[it.id] ?? 0)
                      );
                      return sum + it.unitPrice * q;
                    },
                    0
                  );

                  return (
                  <div className="space-y-4 rounded-xl border-2 border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/30 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-red-950 dark:text-red-200">
                        {isPaidLikeOrder
                          ? "Pembatalan Order / Batal Menu Per Item"
                          : "Pembatalan Order (Belum Dibayar)"}
                      </h4>
                      <p className="mt-0.5 text-xs text-red-800 dark:text-red-300">
                        {selectedOrder.status === "pending"
                          ? "Order masih PENDING (belum dibayar). Pembatalan akan menghentikan pesanan tanpa catatan refund uang."
                          : selectedOrder.status === "served"
                            ? "PERHATIAN: Order berstatus SERVED (sudah disajikan). Hanya OWNER yang dapat membatalkan order atau itemnya, dan hanya untuk Kesalahan Outlet."
                            : selectedOrder.isEntertain
                              ? `Order ini adalah ENTERTAIN (${formatRupiah(selectedOrder.total)}). Pembatalan akan mengembalikan stok bahan baku tanpa refund uang tunai.`
                              : `Order sudah dibayar (${formatRupiah(selectedOrder.total)}). Pilih batalkan semua atau pilih item tertentu untuk refund sebagian & pengembalian stok.`}
                      </p>
                    </div>

                    {isPaidLikeOrder && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCancelScope("full")}
                          className={`min-h-11 rounded-lg border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                            cancelScope === "full"
                              ? "border-2 border-red-600 bg-red-100/80 text-red-950 dark:border-red-500 dark:bg-red-950/70 dark:text-red-100"
                              : "border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200"
                          }`}
                        >
                          Batalkan Semua Order
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelScope("partial")}
                          className={`min-h-11 rounded-lg border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                            cancelScope === "partial"
                              ? "border-2 border-red-600 bg-red-100/80 text-red-950 dark:border-red-500 dark:bg-red-950/70 dark:text-red-100"
                              : "border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200"
                          }`}
                        >
                          Batalkan Menu Per Item
                        </button>
                      </div>
                    )}

                    {isPaidLikeOrder && cancelScope === "partial" && (
                      <div className="space-y-2 rounded-xl border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 p-3">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                          <span>Pilih Qty Item yang Dibatalkan:</span>
                          <span className="text-red-700 dark:text-red-400 tabular-nums">
                            Estimasi Void: {formatRupiah(estimatedPartialRefund)}
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {selectedOrder.items.map((it) => {
                            const cancelQty = Math.min(
                              it.qty,
                              Math.max(0, voidItemQtys[it.id] ?? 0)
                            );
                            return (
                              <div
                                key={it.id}
                                className="flex items-center justify-between gap-2 py-2"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                                    {it.productName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Dipesan: {it.qty}x @{" "}
                                    {formatRupiah(it.unitPrice)}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={cancelQty <= 0}
                                    onClick={() =>
                                      setVoidItemQtys((prev) => ({
                                        ...prev,
                                        [it.id]: Math.max(0, cancelQty - 1),
                                      }))
                                    }
                                    className="h-9 w-9 p-0"
                                  >
                                    -
                                  </Button>
                                  <span className="w-8 text-center text-xs font-extrabold tabular-nums text-red-700 dark:text-red-300">
                                    {cancelQty}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={cancelQty >= it.qty}
                                    onClick={() =>
                                      setVoidItemQtys((prev) => ({
                                        ...prev,
                                        [it.id]: Math.min(it.qty, cancelQty + 1),
                                      }))
                                    }
                                    className="h-9 w-9 p-0"
                                  >
                                    +
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {isVoidingAllItems && (
                          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                            Semua item dipilih — sistem otomatis membatalkan
                            seluruh order.
                          </p>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-slate-200">
                        Kategori Alasan Pembatalan (Pilih Salah Satu)
                      </label>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setCancelCategory("outlet_fault")}
                          className={`min-h-11 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                            cancelCategory === "outlet_fault"
                              ? "border-2 border-red-600 bg-red-100/80 text-red-950 dark:border-red-500 dark:bg-red-950/60 dark:text-red-100"
                              : "border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 hover:bg-zinc-50 dark:hover:bg-slate-800"
                          }`}
                        >
                          Kesalahan Outlet (Bahan habis / salah masak / kualitas)
                        </button>
                        {selectedOrder.status !== "served" && (
                          <button
                            type="button"
                            onClick={() => setCancelCategory("other")}
                            className={`min-h-11 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                              cancelCategory === "other"
                                ? "border-2 border-red-600 bg-red-100/80 text-red-950 dark:border-red-500 dark:bg-red-950/60 dark:text-red-100"
                                : "border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 hover:bg-zinc-50 dark:hover:bg-slate-800"
                            }`}
                          >
                            Alasan Lainnya (Batal sebelum masak / permintaan khusus)
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-800 dark:text-slate-200">
                        Keterangan Alasan Lengkap (Wajib)
                      </label>
                      <Input
                        type="text"
                        placeholder="Jelaskan alasan pembatalan secara spesifik..."
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        className="min-h-11 bg-white dark:bg-slate-900"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setActionMode("payment")}
                        className="min-h-11"
                      >
                        Kembali
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={
                          isSubmitting ||
                          cancelReason.trim().length < 3 ||
                          (isPaidLikeOrder &&
                            cancelScope === "partial" &&
                            selectedVoidQtyTotal === 0)
                        }
                        onClick={handleCancelOrder}
                        className="min-h-11"
                      >
                        {selectedOrder.status === "pending"
                          ? "Konfirmasi Batalkan Order"
                          : isPaidLikeOrder && cancelScope === "partial"
                            ? `Batalkan ${selectedVoidQtyTotal} Item Terpilih`
                            : selectedOrder.isEntertain
                              ? "Batalkan Order Entertain"
                              : `Batalkan & Catat Refund ${formatRupiah(selectedOrder.total)}`}
                      </Button>
                    </div>
                  </div>
                  );
                })()}

                {/* RINGKASAN ENTERTAIN / PEMBAYARAN & REFUND */}
                {selectedOrder.isEntertain && (
                  <div className="rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 p-3.5 text-xs text-purple-950 dark:text-purple-200">
                    <p className="font-bold">
                      Order Entertain (Menu Gratis — Non-Kas)
                    </p>
                    <p className="mt-1">
                      Alasan / Penerima:{" "}
                      <strong>{selectedOrder.entertainReason || "-"}</strong> •
                      Nilai Menu: {formatRupiah(selectedOrder.total)}
                    </p>
                  </div>
                )}

                {/* RINGKASAN PEMBAYARAN & REFUND UNTUK ORDER YANG SUDAH SELESAI / DIBATALKAN */}
                {selectedOrder.payment && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-950 dark:text-emerald-200">
                    <p className="font-bold">
                      Informasi Pembayaran Sah (
                      {selectedOrder.payment.method === "split"
                        ? "Split (Tunai + QRIS)"
                        : selectedOrder.payment.method === "qris"
                          ? "QRIS di Meja"
                          : "Tunai di Kasir"}
                      )
                    </p>
                    <p className="mt-1">
                      Diterima:{" "}
                      <strong>
                        {formatRupiah(selectedOrder.payment.amountReceived)}
                      </strong>{" "}
                      • Kembalian:{" "}
                      <strong>
                        {formatRupiah(selectedOrder.payment.changeAmount)}
                      </strong>{" "}
                      • Waktu: {formatDateTimeWIB(selectedOrder.payment.createdAt)}
                    </p>
                    {selectedOrder.payment.splits &&
                      selectedOrder.payment.splits.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {selectedOrder.payment.splits.map((sp, idx) => (
                            <span
                              key={`${sp.method}-${idx}`}
                              className="inline-flex items-center rounded-md border border-emerald-300 dark:border-emerald-700 bg-white/80 dark:bg-slate-900/80 px-2 py-0.5 text-[11px] font-semibold"
                            >
                              {sp.method === "cash" ? "Tunai" : "QRIS"}:{" "}
                              {formatRupiah(sp.amount)}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {selectedOrder.refund && (
                  <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-950 dark:text-red-200">
                    <p className="font-bold">
                      Catatan Refund Tunai:{" "}
                      {formatRupiah(selectedOrder.refund.amount)}
                    </p>
                    <p className="mt-1">
                      Kategori:{" "}
                      <strong>
                        {selectedOrder.refund.reasonCategory === "outlet_fault"
                          ? "Kesalahan Outlet"
                          : "Lainnya"}
                      </strong>{" "}
                      • Alasan: &ldquo;{selectedOrder.refund.reason}&rdquo;
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
          </div>
        </div>
      </div>
      </div>

      {/* POPUP MODAL QRIS TAGIHAN DI LAYAR KASIR */}
      {showQrisPopup && selectedOrder && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isSubmitting) setShowQrisPopup(false);
          }}
        >
          <div
            className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <Badge className="mb-1 bg-[#1E88E5] text-white">
                  QRIS TAGIHAN ORDER #{selectedOrder.orderNo}
                </Badge>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {initialData.outlet.qrisMerchantName ||
                    initialData.outlet.name}
                </h3>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedOrder.tableName}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowQrisPopup(false)}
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
                  {formatRupiah(selectedOrder.total)}
                </p>
              </div>

              <div className="mx-auto flex w-fit flex-col items-center justify-center rounded-2xl border-2 border-slate-900 bg-white p-4 shadow-sm">
                {qrisPopupSvgMarkup === null ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={(initialData.outlet.qrisRawPayload ?? "").trim()}
                    alt="QRIS Toko"
                    className="h-64 w-64 object-contain"
                  />
                ) : (
                  <div
                    className="h-64 w-64"
                    dangerouslySetInnerHTML={{
                      __html: qrisPopupSvgMarkup,
                    }}
                  />
                )}
              </div>

              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-3 text-center text-xs text-emerald-950 dark:text-emerald-200">
                <p className="font-bold text-emerald-800 dark:text-emerald-300">
                  Ketik / Pastikan Nominal Tagihan: {formatRupiah(selectedOrder.total)}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Arahkan pelanggan scan QRIS di atas dengan m-Banking / e-Wallet (BCA, Mandiri, BRI, BNI, GoPay, OVO, ShopeePay, Dana, dll) dan ketik nominal tagihan di atas.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setShowQrisPopup(false)}
                className="min-h-11 sm:w-1/3"
              >
                Tutup
              </Button>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  await handleVerifyQrisPayment();
                  setShowQrisPopup(false);
                }}
                className="min-h-11 flex-1 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {isSubmitting
                  ? "Memproses..."
                  : "Pembayaran QRIS Sesuai — Terima Order"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP MODAL PESANAN BARU / KLAIM QRIS MASUK DARI MEJA */}
      {incomingOrderAlert && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl border-2 border-emerald-500 dark:border-emerald-700 bg-white dark:bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 animate-pulse">
                  <Bell className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                      {activeIncomingQueueItem?.kind === "qris_claimed"
                        ? "Konfirmasi Pembayaran QRIS Masuk!"
                        : "Order Masuk dari Meja!"}
                    </h3>
                    {incomingAlertQueue.length > 1 && (
                      <Badge variant="warning" className="font-bold">
                        Antrean 1 dari {incomingAlertQueue.length}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeIncomingQueueItem?.kind === "qris_claimed"
                      ? "Pelanggan menekan tombol 'Saya Sudah Bayar'. Bunyi beep terus berdering sampai Anda klik Terima Pesanan."
                      : "Pesanan baru masuk dari pelanggan. Bunyi beep tidak akan berhenti sampai Anda klik Terima Pesanan."}
                  </p>
                </div>
              </div>
            </div>

            <div className="my-4 space-y-3">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 text-sm border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Nomor Meja</p>
                  <p className="text-base font-black text-slate-900 dark:text-slate-100">
                    {incomingOrderAlert.tableNo
                      ? `Meja ${incomingOrderAlert.tableNo}`
                      : "Takeaway / Manual"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Nomor Order</p>
                  <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                    #{incomingOrderAlert.orderNo}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Metode</p>
                  <Badge variant="outline" className="mt-0.5 font-bold uppercase text-[11px]">
                    {incomingOrderAlert.paymentChoice === "qris"
                      ? "QRIS di Meja"
                      : "Tunai di Kasir"}
                  </Badge>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Tagihan</p>
                  <p className="text-base font-black text-emerald-700 dark:text-emerald-400">
                    {formatRupiah(incomingOrderAlert.total)}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  Rincian Item ({incomingOrderAlert.items.reduce((acc, it) => acc + it.qty, 0)} item):
                </p>
                <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-2.5 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {incomingOrderAlert.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between py-1.5 first:pt-0 last:pb-0">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.qty}x {item.productName}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400">
                        {formatRupiah(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              {incomingAlertQueue.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    selectOrder(incomingOrderAlert);
                    setActiveTab("pending");
                    acknowledgeAllIncomingOrders();
                    onSwitchToKasirTab?.();
                  }}
                  className="min-h-11 sm:w-auto font-semibold"
                >
                  Terima Semua ({incomingAlertQueue.length})
                </Button>
              )}
              <Button
                type="button"
                onClick={() => {
                  selectOrder(incomingOrderAlert);
                  setActiveTab("pending");
                  acknowledgeIncomingOrder(incomingOrderAlert.id);
                  onSwitchToKasirTab?.();
                }}
                className="min-h-11 flex-1 bg-emerald-700 font-bold text-white hover:bg-emerald-800 shadow-sm"
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                Terima Pesanan
              </Button>
            </div>
          </div>
        </div>
      )}

      <StationPrintDialog
        open={Boolean(printDialogTarget)}
        orderId={printDialogTarget?.orderId ?? null}
        orderNo={printDialogTarget?.orderNo ?? ""}
        isOpenBill={Boolean(printDialogTarget?.isOpenBill)}
        printerStations={initialData.printerStations}
        stationBtStates={printController.stationBtStates}
        onClose={() => setPrintDialogTarget(null)}
      />

      {showReopenOpenBillModal && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  <ReceiptText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Buka Open Bill (#{selectedOrder.orderNo})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedOrder.tableName} • {formatRupiah(selectedOrder.total)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog Open Bill"
                onClick={() => setShowReopenOpenBillModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Order yang sudah dibayar akan dibuka kembali ke{" "}
              <strong>Menunggu Pembayaran (Open Bill)</strong> agar dapat
              dibayar ulang dengan <strong>Split (Tunai + QRIS)</strong> atau
              metode lainnya. Stok bahan baku &amp; progres Dapur/Antar tidak
              dipotong atau dimasak ulang.
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reopen-open-bill-reason"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Alasan Buka Kembali Open Bill (Wajib Audit)
              </label>
              <Input
                id="reopen-open-bill-reason"
                type="text"
                value={reopenOpenBillReason}
                onChange={(e) => setReopenOpenBillReason(e.target.value)}
                placeholder="Contoh: Split Pembayaran Tunai + QRIS"
                maxLength={200}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setShowReopenOpenBillModal(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={
                  isSubmitting || reopenOpenBillReason.trim().length < 3
                }
                onClick={handleConfirmReopenToOpenBill}
                className="bg-emerald-700 font-bold text-white hover:bg-emerald-800"
              >
                {isSubmitting ? "Memproses..." : "Buka Open Bill & Split Bayar"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
