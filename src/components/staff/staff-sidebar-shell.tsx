"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Smartphone,
  ClipboardCheck,
  Boxes,
  Receipt,
  Building2,
  Settings,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Store,
  Sparkles,
  Menu as MenuIcon,
  X as CloseIcon,
  KeyRound,
  BellRing,
  Warehouse,
  MapPin,
} from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { unlockAudioContext } from "@/lib/audio";
import {
  canRoleAccessPathname,
  hasUserPermission,
  ROLE_LABELS_ID,
  type StaffNavItem,
} from "@/lib/auth";
import type { SidebarOutletView } from "@/lib/outlets";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { UserCustomPermissions, UserRole } from "@/lib/types/database";
import { changeOwnPasswordAction } from "@/server/auth";
import type { StaffSidebarBadges } from "@/server/inventory";
import {
  leaveActiveOutletAction,
  switchActiveOutletAction,
} from "@/server/outlets";

interface StaffSidebarShellProps {
  staff: {
    fullName: string;
    role: UserRole;
    customPermissions?: UserCustomPermissions | null;
  };
  navItems: ReadonlyArray<StaffNavItem>;
  badges: StaffSidebarBadges;
  outlets?: SidebarOutletView[];
  activeOutletId?: string | null;
  logoutAction: () => Promise<void>;
  children: React.ReactNode;
}

interface SubMenuChildItem {
  href: string;
  label: string;
}

interface SubMenuItem {
  href: string;
  label: string;
  badgeCount?: number;
  children?: ReadonlyArray<SubMenuChildItem>;
}

interface MainMenuGroup {
  id: string;
  label: string;
  icon: React.ReactNode;
  roles: ReadonlyArray<UserRole>;
  items: SubMenuItem[];
}

export function StaffSidebarShell({
  staff,
  badges,
  outlets = [],
  activeOutletId,
  logoutAction,
  children,
}: StaffSidebarShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);

  // Otomatis lipat sidebar saat dibuka di layar tablet (1024px-1279px) agar ruang kerja kasir luas
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const width = window.innerWidth;
    if (width >= 1024 && width < 1280) {
      setSidebarCollapsed(true);
    }
  }, []);
  const [pendingHref, setPendingHref] = React.useState<string | null>(null);
  const [outletMenuOpen, setOutletMenuOpen] = React.useState(false);
  const [isSwitchingOutlet, startSwitchTransition] = React.useTransition();
  const [passwordModalOpen, setPasswordModalOpen] = React.useState(false);
  const [currentPw, setCurrentPw] = React.useState("");
  const [nextPw, setNextPw] = React.useState("");
  const [confirmNextPw, setConfirmNextPw] = React.useState("");
  const [isUpdatingPw, startPwTransition] = React.useTransition();
  const prefetchedHrefsRef = React.useRef<Set<string>>(new Set());
  const prefetchTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const cancelPendingPrefetch = React.useCallback(() => {
    if (prefetchTimerRef.current) {
      clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    const handleUnlockAudio = () => {
      void unlockAudioContext();
    };
    window.addEventListener("pointerdown", handleUnlockAudio, { passive: true });
    window.addEventListener("keydown", handleUnlockAudio, { passive: true });
    return () => {
      cancelPendingPrefetch();
      window.removeEventListener("pointerdown", handleUnlockAudio);
      window.removeEventListener("keydown", handleUnlockAudio);
    };
  }, [cancelPendingPrefetch]);

  // Realtime notifikasi mutasi masuk & request barang outlet
  React.useEffect(() => {
    if (
      staff.role !== "owner" &&
      staff.role !== "warehouse" &&
      staff.role !== "cashier"
    ) {
      return;
    }
    let active = true;
    let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    try {
      supabase = createSupabaseBrowserClient();
    } catch {
      return;
    }

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRealtimeRefresh = () => {
      if (!active) return;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (active) router.refresh();
      }, 500);
    };

    const channel = supabase
      .channel(`warehouse-alerts-${activeOutletId ?? "holding"}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "warehouse_transfers" },
        (payload) => {
          if (!active) return;
          const row = payload.new as {
            target_type?: string;
            target_outlet_id?: string | null;
            source_label?: string;
            transfer_no?: string;
          };
          if (
            activeOutletId &&
            row.target_type === "outlet" &&
            row.target_outlet_id === activeOutletId
          ) {
            toast.info(
              `Kiriman barang masuk ${row.transfer_no ?? ""} dari ${row.source_label ?? "Gudang"}! Buka Transfer Stok untuk Terima/Tolak.`
            );
          } else if (
            row.target_type === "central" &&
            hasUserPermission(staff.role, staff.customPermissions, "gudang_umum")
          ) {
            toast.info(
              `Ada retur kiriman masuk ${row.transfer_no ?? ""} ke Gudang Umum.`
            );
          }
          scheduleRealtimeRefresh();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "warehouse_transfers" },
        () => {
          scheduleRealtimeRefresh();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "outlet_stock_requests" },
        (payload) => {
          if (!active) return;
          if (
            payload.eventType === "INSERT" &&
            hasUserPermission(staff.role, staff.customPermissions, "gudang_umum")
          ) {
            const row = payload.new as {
              request_no?: string;
              outlet_name_snapshot?: string;
            };
            toast.info(
              `Request barang baru ${row.request_no ?? ""} dari ${row.outlet_name_snapshot ?? "Outlet"}!`
            );
          }
          scheduleRealtimeRefresh();
        }
      )
      .subscribe();

    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      if (supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [activeOutletId, router, staff.customPermissions, staff.role]);

  const prefetchRouteOnce = React.useCallback(
    (href: string) => {
      const cleanPath = href.split("?")[0] ?? href;
      if (cleanPath === pathname || prefetchedHrefsRef.current.has(href)) {
        return;
      }
      prefetchedHrefsRef.current.add(href);
      router.prefetch(href);
    },
    [pathname, router]
  );

  const scheduleHoverPrefetch = React.useCallback(
    (href: string) => {
      cancelPendingPrefetch();
      const cleanPath = href.split("?")[0] ?? href;
      if (cleanPath === pathname || prefetchedHrefsRef.current.has(href)) {
        return;
      }
      prefetchTimerRef.current = setTimeout(() => {
        prefetchTimerRef.current = null;
        prefetchRouteOnce(href);
      }, 100);
    },
    [cancelPendingPrefetch, pathname, prefetchRouteOnce]
  );

  const isOwner = staff.role === "owner";
  const [optimisticOutletId, setOptimisticOutletId] = React.useState<
    string | null | undefined
  >(activeOutletId);
  React.useEffect(() => {
    setOptimisticOutletId(activeOutletId);
  }, [activeOutletId]);

  const effectiveOutletId = isOwner ? optimisticOutletId : activeOutletId;
  const isHoldingMode = isOwner && !effectiveOutletId;
  const canViewDashboard = hasUserPermission(
    staff.role,
    staff.customPermissions,
    "dashboard"
  );

  const currentOutlet = React.useMemo(() => {
    if (isHoldingMode) {
      return null;
    }
    return (
      outlets.find((o) => o.id === effectiveOutletId) ??
      (!isOwner ? (outlets[0] ?? null) : null)
    );
  }, [outlets, effectiveOutletId, isHoldingMode, isOwner]);

  const handleSwitchOutlet = (targetId: string) => {
    if (!isOwner) return;
    setOutletMenuOpen(false);
    setOptimisticOutletId(targetId);
    startSwitchTransition(async () => {
      try {
        const res = await switchActiveOutletAction(targetId);
        if (res.ok) {
          toast.success(res.message);
          router.refresh();
        } else {
          setOptimisticOutletId(activeOutletId);
          toast.error(res.message);
        }
      } catch {
        setOptimisticOutletId(activeOutletId);
        toast.error("Gagal mengganti outlet. Silakan coba lagi.");
      }
    });
  };

  const handleLeaveOutlet = () => {
    if (!isOwner) return;
    setOutletMenuOpen(false);
    setOptimisticOutletId(null);
    startSwitchTransition(async () => {
      try {
        const res = await leaveActiveOutletAction();
        if (res.ok) {
          toast.success(res.message);
          router.push("/dashboard");
          router.refresh();
        } else {
          setOptimisticOutletId(activeOutletId);
          toast.error(res.message);
        }
      } catch {
        setOptimisticOutletId(activeOutletId);
        toast.error("Gagal kembali ke Portal Owner. Silakan coba lagi.");
      }
    });
  };

  // Daftar Grup Menu Identik ESB POSLite dengan Ikon Garis Monokrom Minimalis (Bebas Emoji)
  const allGroups: MainMenuGroup[] = React.useMemo(() => {
    return [
      {
        id: "dashboard",
        label: "Beranda",
        icon: <LayoutDashboard className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner"],
        items: [
          { href: "/dashboard", label: "Dashboard" },
          { href: "/dashboard/stok-menu", label: "Stok Menu" },
        ],
      },
      {
        id: "absensi",
        label: "Absensi GPS",
        icon: <MapPin className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner", "cashier", "warehouse", "kitchen", "waiter"],
        items: [
          { href: "/absensi", label: "Presensi GPS Karyawan" },
          { href: "/absensi?tab=lokasi", label: "Lokasi & Radius Absen" },
          { href: "/absensi?tab=rekap", label: "Rekap & Log Fake GPS" },
        ],
      },
      {
        id: "operasional",
        label: "Kasir & Pesanan",
        icon: <Smartphone className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner", "cashier", "kitchen", "waiter"],
        items: [
          ...(staff.role === "owner" || staff.role === "cashier"
            ? [
              {
                href: "/kasir",
                label: "Pesanan",
                badgeCount: badges.pending_orders,
              },
              { href: "/order-manual", label: "POS / Order Manual" },
            ]
            : []),
          ...(staff.role === "kitchen"
            ? [{ href: "/dapur", label: "Layar Kitchen (KDS)" }]
            : []),
          ...(staff.role === "waiter"
            ? [{ href: "/antar", label: "Layar Antar Meja" }]
            : []),
        ],
      },
      {
        id: "closing-shift",
        label: "CLOSING SHIFT",
        icon: <ClipboardCheck className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner", "cashier"],
        items: [
          { href: "/closing-shift/kas", label: "Kas Awal, Kas Akhir & Penutup" },
          { href: "/closing-shift/riwayat", label: "Riwayat Closing Shift" },
          { href: "/closing-shift/pembukuan-masuk", label: "Pembukuan Uang Masuk" },
          { href: "/closing-shift/pembukuan-keluar", label: "Pembukuan Uang Keluar" },
          { href: "/closing-shift/penjualan", label: "Penjualan Menu / Shift" },
          { href: "/closing-shift/pembatalan", label: "Pembatalan & Void Item" },
        ],
      },
      {
        id: "menu-kedai",
        label: "Menu & Kedai",
        icon: <Building2 className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner"],
        items: [{ href: "/dashboard/produk", label: "Daftar Menu & Kategori" }],
      },
      {
        id: "laporan",
        label: "Laporan",
        icon: <Receipt className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner"],
        items: [
          { href: "/dashboard/transaksi", label: "Laporan Penjualan & Struk" },
          { href: "/dashboard/transaksi?tab=menu", label: "Penjualan Berdasarkan Menu" },
          { href: "/dashboard/keuangan?tab=aruskas", label: "Laporan Laba Rugi & Pajak" },
        ],
      },
      {
        id: "inventori",
        label: "Inventory",
        icon: <Boxes className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner"],
        items: [
          {
            href: "/dashboard/transfer-stok",
            label: "Konfirmasi & Mutasi Barang",
            badgeCount: badges.pending_transfers,
          },
          {
            href: "/dashboard/request-barang",
            label: "Request Barang ke Gudang Umum",
            badgeCount: badges.low_stock,
          },
          {
            href: "/dashboard/inventory/min-stok",
            label: "Master Minimal Stok",
          },
          {
            href: "/dashboard/opname",
            label: "Stock Opname",
            badgeCount: badges.pending_opnames,
          },
          {
            href: "/dashboard/inventory/kartu-stok",
            label: "Kartu Stok Outlet",
          },
          {
            href: "/dashboard/waste",
            label: "Barang Rusak (Waste)",
          },
        ],
      },
      {
        id: "gudang-umum",
        label: "Gudang Umum (Pusat)",
        icon: <Warehouse className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner", "warehouse"],
        items: [
          {
            href: "/dashboard/gudang-umum",
            label: "Master Barang & Pemetaan",
          },
          {
            href: "/dashboard/gudang-umum/min-stok",
            label: "Master Minimal Stok",
          },
          {
            href: "/dashboard/gudang-umum/restok-alert",
            label: "Restok Alert",
            badgeCount: badges.central_low_stock,
          },
          {
            href: "/dashboard/gudang-umum/kategori",
            label: "Master Kategori Barang",
          },
          {
            href: "/dashboard/gudang-umum/supplier",
            label: "Master Supplier Pusat",
          },
          {
            href: "/dashboard/gudang-umum/po",
            label: "PO Masuk Pusat",
          },
          {
            href: "/dashboard/gudang-umum/distribusi",
            label: "Mutasi & Request Outlet",
            badgeCount:
              badges.pending_central_requests +
              badges.incoming_central_transfers,
          },
          {
            href: "/dashboard/gudang-umum/opname",
            label: "SO Gudang Umum",
            badgeCount: badges.central_pending_opnames,
          },
          {
            href: "/dashboard/gudang-umum/kartu-stok",
            label: "Kartu Stok Pusat",
          },
        ],
      },
      {
        id: "pengaturan",
        label: "Pengaturan",
        icon: <Settings className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: ["owner"],
        items: [
          { href: "/dashboard/cabang", label: "Pengaturan Cabang / Kedai" },
          { href: "/absensi?tab=lokasi", label: "Lokasi & Radius Absensi GPS" },
          { href: "/dashboard/printer", label: "Pengaturan Printer" },
          { href: "/dashboard/landing-page", label: "Landing Page / Banner" },
          { href: "/dashboard/meja", label: "QR Code Meja" },
          { href: "/dashboard/pengaturan", label: "Pajak, Servis, dan QRIS" },
        ],
      },
    ];
  }, [staff.role, badges]);

  // Filter grup sesuai role & custom per-user permissions (Mode Holding Owner mempertahankan Beranda + Laporan + Akses & Keamanan)
  const visibleGroups: MainMenuGroup[] = React.useMemo(() => {
    if (isHoldingMode) {
      return [
        {
          id: "holding-dashboard",
          label: "Beranda",
          icon: <LayoutDashboard className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
          roles: ["owner"],
          items: [
            { href: "/dashboard", label: "Dashboard" },
          ],
        },
        {
          id: "holding-absensi",
          label: "Absensi GPS",
          icon: <MapPin className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
          roles: ["owner"],
          items: [
            { href: "/absensi", label: "Presensi GPS" },
            { href: "/absensi?tab=lokasi", label: "Atur Lokasi & Radius" },
            { href: "/absensi?tab=rekap", label: "Rekap & Keamanan GPS" },
          ],
        },
        {
          id: "holding-laporan",
          label: "Laporan",
          icon: <Receipt className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
          roles: ["owner"],
          items: [
            { href: "/dashboard/transaksi", label: "Laporan Penjualan & Struk" },
            { href: "/dashboard/keuangan?tab=aruskas", label: "Laporan Laba Rugi & Pajak" },
          ],
        },
        {
          id: "holding-gudang-umum",
          label: "Gudang Umum (Pusat)",
          icon: <Warehouse className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
          roles: ["owner"],
          items: [
            {
              href: "/dashboard/gudang-umum",
              label: "Master Barang & Pemetaan",
            },
            {
              href: "/dashboard/gudang-umum/min-stok",
              label: "Master Minimal Stok",
            },
            {
              href: "/dashboard/gudang-umum/restok-alert",
              label: "Restok Alert",
              badgeCount: badges.central_low_stock,
            },
            {
              href: "/dashboard/gudang-umum/kategori",
              label: "Master Kategori Barang",
            },
            { href: "/dashboard/gudang-umum/supplier", label: "Master Supplier Pusat" },
            { href: "/dashboard/gudang-umum/po", label: "PO Masuk Pusat" },
            {
              href: "/dashboard/gudang-umum/distribusi",
              label: "Mutasi & Request Outlet",
              badgeCount:
                badges.pending_central_requests +
                badges.incoming_central_transfers,
            },
            {
              href: "/dashboard/gudang-umum/opname",
              label: "SO Gudang Umum",
              badgeCount: badges.central_pending_opnames,
            },
            { href: "/dashboard/gudang-umum/kartu-stok", label: "Kartu Stok Pusat" },
          ],
        },
        {
          id: "holding-akses",
          label: "Akses & Keamanan",
          icon: <Settings className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
          roles: ["owner"],
          items: [
            { href: "/dashboard/cabang", label: "Setting Outlet" },
            { href: "/dashboard/printer", label: "Pengaturan Printer" },
            { href: "/dashboard/pengaturan-utama", label: "Notifikasi & Report Harian" },
            { href: "/dashboard/staf", label: "Kelola Staf & Hak Akses" },
            { href: "/dashboard/audit", label: "Jejak Audit Sistem" },
          ],
        },
      ];
    }

    if (staff.role === "owner") {
      return allGroups;
    }

    // Untuk staf non-owner, tampilkan semua menu yang diizinkan oleh Role + customPermissions (promosi)
    const promotedCatalog: MainMenuGroup[] = [
      {
        id: "dashboard",
        label: "Beranda",
        icon: <LayoutDashboard className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/dashboard", label: "Dashboard" },
          { href: "/dashboard/stok-menu", label: "Stok Menu" },
          { href: "/dashboard/keuangan?tab=aruskas", label: "Pembukuan" },
        ],
      },
      {
        id: "absensi",
        label: "Absensi GPS",
        icon: <MapPin className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/absensi", label: "Presensi GPS Saya" },
        ],
      },
      {
        id: "operasional",
        label: "Kasir & Pesanan",
        icon: <Smartphone className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          {
            href: "/kasir",
            label: "Pesanan",
            badgeCount: badges.pending_orders,
          },
          { href: "/order-manual", label: "POS / Order Manual" },
          { href: "/dapur", label: "Layar Kitchen (KDS)" },
          { href: "/antar", label: "Layar Antar Meja" },
        ],
      },
      {
        id: "closing-shift",
        label: "CLOSING SHIFT",
        icon: <ClipboardCheck className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/closing-shift/kas", label: "Kas Awal, Kas Akhir & Penutup" },
          { href: "/closing-shift/riwayat", label: "Riwayat Closing Shift" },
          { href: "/closing-shift/pembukuan-masuk", label: "Pembukuan Uang Masuk" },
          { href: "/closing-shift/pembukuan-keluar", label: "Pembukuan Uang Keluar" },
          { href: "/closing-shift/penjualan", label: "Penjualan Menu / Shift" },
          { href: "/closing-shift/pembatalan", label: "Pembatalan & Void Item" },
        ],
      },
      {
        id: "menu-kedai",
        label: "Menu & Kedai",
        icon: <Building2 className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/dashboard/produk", label: "Daftar Menu & Kategori" },
        ],
      },
      {
        id: "laporan",
        label: "Laporan",
        icon: <Receipt className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/dashboard/transaksi", label: "Laporan Penjualan & Struk" },
          { href: "/dashboard/transaksi?tab=menu", label: "Penjualan Berdasarkan Menu" },
          { href: "/dashboard/keuangan?tab=aruskas", label: "Laporan Laba Rugi & Pajak" },
        ],
      },
      {
        id: "inventori",
        label: "Inventory",
        icon: <Boxes className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          {
            href: "/dashboard/transfer-stok",
            label: "Konfirmasi & Mutasi Barang",
            badgeCount: badges.pending_transfers,
          },
          {
            href: "/dashboard/request-barang",
            label: "Request Barang ke Gudang Umum",
            badgeCount: badges.low_stock,
          },
          {
            href: "/dashboard/inventory/min-stok",
            label: "Master Minimal Stok",
          },
          {
            href: "/dashboard/opname",
            label: "Stock Opname",
            badgeCount: badges.pending_opnames,
          },
          {
            href: "/dashboard/inventory/kartu-stok",
            label: "Kartu Stok Outlet",
          },
          { href: "/dashboard/waste", label: "Barang Rusak (Waste)" },
        ],
      },
      {
        id: "gudang-umum",
        label: "Gudang Umum (Pusat)",
        icon: <Warehouse className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          {
            href: "/dashboard/gudang-umum",
            label: "Master Barang & Pemetaan",
          },
          {
            href: "/dashboard/gudang-umum/min-stok",
            label: "Master Minimal Stok",
          },
          {
            href: "/dashboard/gudang-umum/restok-alert",
            label: "Restok Alert",
            badgeCount: badges.central_low_stock,
          },
          {
            href: "/dashboard/gudang-umum/kategori",
            label: "Master Kategori Barang",
          },
          {
            href: "/dashboard/gudang-umum/supplier",
            label: "Master Supplier Pusat",
          },
          {
            href: "/dashboard/gudang-umum/po",
            label: "PO Masuk Pusat",
          },
          {
            href: "/dashboard/gudang-umum/distribusi",
            label: "Mutasi & Request Outlet",
            badgeCount:
              badges.pending_central_requests +
              badges.incoming_central_transfers,
          },
          {
            href: "/dashboard/gudang-umum/opname",
            label: "SO Gudang Umum",
            badgeCount: badges.central_pending_opnames,
          },
          {
            href: "/dashboard/gudang-umum/kartu-stok",
            label: "Kartu Stok Pusat",
          },
        ],
      },
      {
        id: "pengaturan",
        label: "Pengaturan",
        icon: <Settings className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/dashboard/cabang", label: "Pengaturan Cabang / Kedai" },
          { href: "/absensi?tab=lokasi", label: "Lokasi & Radius Absensi GPS" },
          { href: "/dashboard/printer", label: "Pengaturan Printer" },
          { href: "/dashboard/landing-page", label: "Landing Page / Banner" },
          { href: "/dashboard/meja", label: "QR Code Meja" },
          { href: "/dashboard/pengaturan", label: "Pajak, Servis, dan QRIS" },
        ],
      },
      {
        id: "master",
        label: "Akses & Keamanan",
        icon: <Settings className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />,
        roles: [staff.role],
        items: [
          { href: "/dashboard/staf", label: "Kelola Staf & Hak Akses" },
          { href: "/dashboard/audit", label: "Jejak Audit Sistem" },
        ],
      },
    ];

    return promotedCatalog
      .map((group) => ({
        ...group,
        items: group.items
          .map((item) => {
            if (!item.children) {
              return item;
            }
            const allowedChildren = item.children.filter((child) => {
              const childPath = child.href.split("?")[0] ?? child.href;
              return canRoleAccessPathname(
                staff.role,
                childPath,
                staff.customPermissions
              );
            });
            return { ...item, children: allowedChildren };
          })
          .filter((item) => {
            if (item.children) {
              return item.children.length > 0;
            }
            const itemPath = item.href.split("?")[0] ?? item.href;
            return canRoleAccessPathname(
              staff.role,
              itemPath,
              staff.customPermissions
            );
          }),
      }))
      .filter((group) => group.items.length > 0);
  }, [allGroups, staff.role, staff.customPermissions, isHoldingMode, badges]);

  // State Accordion: menentukan grup mana yang sedang terbuka (expand)
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of visibleGroups) {
      if (isHoldingMode) {
        initial[group.id] = true;
      } else {
        const hasActive = group.items.some((it) => {
          if (it.children?.length) {
            return it.children.some((c) => {
              const cp = c.href.split("?")[0] ?? c.href;
              return pathname === cp || pathname.startsWith(`${cp}/`);
            });
          }
          const itemPath = it.href.split("?")[0] ?? it.href;
          return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
        });
        initial[group.id] = hasActive;
      }
    }
    if (!Object.values(initial).some(Boolean) && visibleGroups[0]) {
      initial[visibleGroups[0].id] = true;
    }
    return initial;
  });

  // State Submenu bersarang (contoh: Menu & Kedai -> Pengaturan)
  const [openSubmenus, setOpenSubmenus] = React.useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of visibleGroups) {
      for (const item of group.items) {
        if (!item.children?.length) continue;
        const submenuKey = `${group.id}:${item.label}`;
        initial[submenuKey] = item.children.some((c) => {
          const cp = c.href.split("?")[0] ?? c.href;
          return pathname === cp || pathname.startsWith(`${cp}/`);
        });
      }
    }
    return initial;
  });

  // Pastikan semua grup menu Holding langsung terbuka saat kembali ke Portal Owner
  React.useEffect(() => {
    if (isHoldingMode) {
      setOpenGroups((prev) => ({
        ...prev,
        "holding-dashboard": true,
        "holding-laporan": true,
        "holding-akses": true,
      }));
    } else if (staff.role === "owner") {
      setOpenGroups((prev) => ({
        ...prev,
        dashboard: true,
      }));
    }
  }, [isHoldingMode, staff.role]);

  // Gunakan ref agar sinkronisasi rute hanya bereaksi terhadap perpindahan pathname (mencegah infinite loop)
  const visibleGroupsRef = React.useRef(visibleGroups);
  React.useEffect(() => {
    visibleGroupsRef.current = visibleGroups;
  }, [visibleGroups]);

  // Sinkronisasi auto-expand saat rute berpindah
  React.useEffect(() => {
    setPendingHref((prev) => (prev !== null ? null : prev));
    for (const group of visibleGroupsRef.current) {
      let groupMatched = false;
      for (const it of group.items) {
        if (it.children?.length) {
          const childMatched = it.children.some((c) => {
            const cp = c.href.split("?")[0] ?? c.href;
            return pathname === cp || pathname.startsWith(`${cp}/`);
          });
          if (childMatched) {
            groupMatched = true;
            const submenuKey = `${group.id}:${it.label}`;
            setOpenSubmenus((prev) =>
              prev[submenuKey] ? prev : { ...prev, [submenuKey]: true }
            );
          }
        } else {
          const itemPath = it.href.split("?")[0] ?? it.href;
          if (pathname === itemPath || pathname.startsWith(`${itemPath}/`)) {
            groupMatched = true;
          }
        }
      }
      if (groupMatched) {
        setOpenGroups((prev) => {
          if (prev[group.id]) return prev;
          return { ...prev, [group.id]: true };
        });
      }
    }
  }, [pathname]);

  function toggleGroup(groupId: string) {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
      setOpenGroups((prev) => ({
        ...prev,
        [groupId]: true,
      }));
      return;
    }
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }

  function isItemActive(href: string) {
    if (pendingHref) {
      return pendingHref === href;
    }
    if (href === "/dashboard") {
      return pathname === "/dashboard";
    }
    if (href === "/closing-shift") {
      return pathname === "/closing-shift";
    }
    if (href === "/dashboard/inventory") {
      return pathname === "/dashboard/inventory";
    }
    if (href === "/dashboard/gudang-umum") {
      return pathname === "/dashboard/gudang-umum";
    }
    const cleanHref = href.split("?")[0] ?? href;
    if (isHoldingMode && href.startsWith("/dashboard/keuangan")) {
      return pathname === "/dashboard/keuangan";
    }
    return pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
  }

  return (
    <div className="flex min-h-screen bg-[#F4F6F9] dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors font-sans">
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Modern Light / Dark Clean Sidebar (Identik ESB POSLite) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col overflow-x-hidden border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xs transition-all duration-200 lg:translate-x-0 print:hidden ${sidebarCollapsed ? "w-18" : "w-64"
          } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {/* Brand Header Kiri Atas: Logo 1621Group Horizontal Panjang + Tombol Lipat/Buka Sidebar */}
        <div
          className={`flex h-15 items-center border-b border-slate-200/80 dark:border-slate-800 py-2 bg-white dark:bg-slate-900 ${sidebarCollapsed ? "justify-center px-2" : "justify-between px-3.5"
            }`}
        >
          {!sidebarCollapsed && (
            <Link
              href={staff.role === "owner" ? "/dashboard" : "/kasir"}
              prefetch={true}
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 min-w-0"
            >
              <div className="relative h-10 w-42 flex items-center">
                <Image
                  src="/logo-1621group.png"
                  alt="1621 Group"
                  width={168}
                  height={47}
                  className="h-full w-auto object-contain object-left"
                  priority
                />
              </div>
            </Link>
          )}

          {/* Tombol Collapse/Expand Sidebar di Dalam Header Sidebar (muat bersih saat collapsed) */}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className="hidden lg:inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-slate-800 text-[#1E88E5] dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
            title={sidebarCollapsed ? "Buka Sidebar" : "Lipat Sidebar"}
            aria-label={sidebarCollapsed ? "Buka Sidebar" : "Lipat Sidebar"}
            aria-expanded={!sidebarCollapsed}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-5 w-5" />
            ) : (
              <PanelLeftClose className="h-5 w-5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 lg:hidden"
            aria-label="Tutup menu"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Accordion: Gaya ESB POSLite Bersih & Minimalis */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3 text-[13px]">
          {visibleGroups.map((group) => {
            const isOpen = !!openGroups[group.id];
            const hasActiveChild = group.items.some((it) =>
              it.children?.length
                ? it.children.some((c) => isItemActive(c.href))
                : isItemActive(it.href)
            );
            const totalGroupBadge = group.items.reduce(
              (acc, it) => acc + (it.badgeCount ?? 0),
              0
            );

            return (
              <div key={group.id} className="mb-1">
                {/* Header Komponen Utama */}
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  title={group.label}
                  className={`group flex w-full items-center justify-between rounded-lg px-3 py-2.5 transition-all cursor-pointer ${isOpen || hasActiveChild
                    ? "bg-[#EBF5FF] text-[#1E88E5] font-semibold dark:bg-sky-950/50 dark:text-sky-300"
                    : "text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white"
                    }`}
                >
                  <div className="flex items-center gap-3 truncate">
                    <span
                      className={`shrink-0 ${isOpen || hasActiveChild
                        ? "text-[#1E88E5] dark:text-sky-300"
                        : "text-slate-500 dark:text-slate-400"
                        }`}
                    >
                      {group.icon}
                    </span>
                    {!sidebarCollapsed && (
                      <span className="truncate">{group.label}</span>
                    )}
                  </div>

                  {!sidebarCollapsed && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {totalGroupBadge > 0 && (
                        <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                          {totalGroupBadge}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-[#1E88E5] dark:text-sky-300" : ""
                          }`}
                      />
                    </div>
                  )}
                </button>

                {/* Sub-item Tanpa Garis Vertikal (Blok Penuh Lembut Persis ESB POSLite) */}
                {isOpen && !sidebarCollapsed && (
                  <div className="mt-1 space-y-0.5 animate-in fade-in slide-in-from-top-1 duration-150">
                    {group.items.map((item) => {
                      if (item.children?.length) {
                        const submenuKey = `${group.id}:${item.label}`;
                        const subOpen = !!openSubmenus[submenuKey];
                        const subActive = item.children.some((c) =>
                          isItemActive(c.href)
                        );
                        return (
                          <div key={submenuKey} className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenSubmenus((prev) => ({
                                  ...prev,
                                  [submenuKey]: !prev[submenuKey],
                                }))
                              }
                              className={`flex w-full items-center justify-between rounded-lg pl-10 pr-3 py-2 text-[13px] transition-all cursor-pointer ${subOpen || subActive
                                ? "bg-[#EBF5FF]/70 dark:bg-sky-950/40 text-[#1E88E5] dark:text-sky-300 font-semibold"
                                : "text-slate-600 dark:text-slate-400 font-normal hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                            >
                              <span className="truncate">{item.label}</span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${subOpen ? "rotate-180 text-[#1E88E5] dark:text-sky-300" : ""
                                  }`}
                              />
                            </button>

                            {subOpen && (
                              <div className="space-y-0.5">
                                {item.children.map((child) => {
                                  const childActive = isItemActive(child.href);
                                  return (
                                    <Link
                                      key={child.href + child.label}
                                      href={child.href}
                                      prefetch={false}
                                      onMouseEnter={() =>
                                        scheduleHoverPrefetch(child.href)
                                      }
                                      onMouseLeave={cancelPendingPrefetch}
                                      onFocus={() => prefetchRouteOnce(child.href)}
                                      onTouchStart={() =>
                                        prefetchRouteOnce(child.href)
                                      }
                                      onClick={() => {
                                        cancelPendingPrefetch();
                                        setPendingHref(child.href);
                                        setMobileOpen(false);
                                      }}
                                      className={`flex items-center justify-between rounded-lg pl-13 pr-3 py-2 text-[12.5px] transition-all ${childActive
                                        ? "bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300 font-semibold"
                                        : "text-slate-600 dark:text-slate-400 font-normal hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                        }`}
                                    >
                                      <span className="truncate">{child.label}</span>
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }

                      const active = isItemActive(item.href);
                      return (
                        <Link
                          key={item.href + item.label}
                          href={item.href}
                          prefetch={false}
                          onMouseEnter={() => scheduleHoverPrefetch(item.href)}
                          onMouseLeave={cancelPendingPrefetch}
                          onFocus={() => prefetchRouteOnce(item.href)}
                          onTouchStart={() => prefetchRouteOnce(item.href)}
                          onClick={() => {
                            cancelPendingPrefetch();
                            setPendingHref(item.href);
                            setMobileOpen(false);
                          }}
                          className={`flex items-center justify-between rounded-lg pl-10 pr-3 py-2 text-[13px] transition-all ${active
                            ? "bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300 font-semibold"
                            : "text-slate-600 dark:text-slate-400 font-normal hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                            }`}
                        >
                          <span className="truncate">{item.label}</span>
                          {(item.badgeCount ?? 0) > 0 && (
                            <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white shrink-0">
                              {item.badgeCount}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Profile Footer */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs">
          <div
            className={`flex items-center gap-2 ${sidebarCollapsed ? "justify-center" : "justify-between"
              }`}
          >
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                  {staff.fullName}
                </div>
                <div className="truncate text-[11px] text-slate-400 dark:text-slate-400">
                  {ROLE_LABELS_ID[staff.role]} &bull;{" "}
                  {currentOutlet ? currentOutlet.name : "Semua Usaha (Owner)"}
                </div>
              </div>
            )}
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-200 dark:hover:border-rose-800 transition-colors cursor-pointer"
                title="Keluar dari sistem"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-all duration-200 print:pl-0 ${sidebarCollapsed ? "lg:pl-18" : "lg:pl-64"
          }`}
      >
        {/* Topbar Biru ESB POSLite (#1E88E5) — Bersih di Kiri, Tips Bisnis & User Login di Kanan */}
        <header className="sticky top-0 z-30 flex h-14 sm:h-15 items-center justify-between gap-2 sm:gap-3 bg-[#1E88E5] dark:bg-slate-900 border-b border-transparent dark:border-slate-800 px-3 text-white shadow-xs sm:px-6 transition-colors print:hidden">
          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Tombol Mobile / Tablet Kecil Toggle */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 lg:hidden cursor-pointer"
              aria-label="Buka menu"
            >
              <MenuIcon className="h-5 w-5" />
            </button>

            {/* Logo Mobile (Hanya tampil di layar HP saat sidebar tersembunyi, Warna Asli Tanpa Invert) */}
            <div className="relative h-9 w-20 flex items-center lg:hidden">
              <Image
                src="/logo-1621group-stacked.png"
                alt="1621 Group"
                width={80}
                height={54}
                className="h-full w-auto object-contain"
                priority
              />
            </div>
          </div>

          {/* Sisi Kanan: Keluar Outlet (Owner inside outlet) + Tips Bisnis + Theme Toggle + Kartu User Login & Cabang Aktif */}
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            {staff.role === "owner" && !isHoldingMode && (
              <button
                type="button"
                onClick={handleLeaveOutlet}
                disabled={isSwitchingOutlet}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 hover:bg-white/25 px-3 text-xs font-semibold text-white transition-colors cursor-pointer"
                title="Kembali ke Portal Utama Owner untuk memilih outlet lain"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Semua Outlet</span>
              </button>
            )}

            {/* Tombol Tips Bisnis di Topbar Biru (Hanya untuk akun dengan akses Dashboard) */}
            {!isHoldingMode && canViewDashboard && (
              <Link
                href="/dashboard#tips-bisnis"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Tips Bisnis</span>
              </Link>
            )}

            {/* Filter Mode Gelap & Terang dengan Ikon Bulan 🌙 / Matahari ☀️ */}
            <ThemeToggle />

            {/* Kartu User Login Profile & Cabang Aktif (Pojok Kanan Atas Persis ESB POSLite) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOutletMenuOpen(!outletMenuOpen)}
                className="flex items-center gap-2.5 rounded-xl bg-white/15 hover:bg-white/25 dark:bg-slate-800 text-white px-3 py-1.5 text-xs transition-all border border-white/20 dark:border-slate-700 cursor-pointer"
                title={
                  isOwner
                    ? "Profil Pengguna & Pilihan Outlet"
                    : "Profil Pengguna & Cabang Penugasan"
                }
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#1E88E5] shadow-2xs overflow-hidden">
                  {currentOutlet?.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={currentOutlet.logoUrl}
                      alt={currentOutlet.name}
                      className="h-full w-full object-contain p-0.5"
                    />
                  ) : currentOutlet || !isOwner ? (
                    <Store className="h-4 w-4" />
                  ) : (
                    <Building2 className="h-4 w-4" />
                  )}
                </div>
                <div className="hidden text-left sm:block">
                  <div className="text-xs font-semibold leading-tight flex items-center gap-1.5 text-white">
                    <span className="truncate max-w-[160px]">
                      {currentOutlet
                        ? currentOutlet.name
                        : isOwner
                          ? "Semua Usaha (Owner)"
                          : "Cabang Penugasan"}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-white/80" />
                  </div>
                  <div className="text-[11px] text-white/85 font-normal truncate max-w-[160px] mt-0.5">
                    {staff.fullName}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-white/80 sm:hidden" />
              </button>

              {/* Dropdown Menu Profil & Outlet */}
              {outletMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setOutletMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 z-50 w-72 rounded-2xl bg-white dark:bg-slate-900 p-2 shadow-2xl border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 mb-1">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        Akun Staf Aktif
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                        {staff.fullName}
                      </div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        Role: {ROLE_LABELS_ID[staff.role]}
                      </div>
                    </div>

                    {isOwner && currentOutlet && (
                      <div className="pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={handleLeaveOutlet}
                          disabled={isSwitchingOutlet}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 transition cursor-pointer"
                        >
                          <Building2 className="h-3.5 w-3.5" />
                          <span>Keluar Outlet (Portal Semua Usaha)</span>
                        </button>
                      </div>
                    )}

                    {isOwner ? (
                      <>
                        <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          {isHoldingMode ? "Masuk ke Outlet" : "Pilih Outlet"}
                        </div>

                        <div className="space-y-1 max-h-60 overflow-y-auto">
                          {outlets.map((out) => {
                            const isSelected = Boolean(currentOutlet && out.id === currentOutlet.id);
                            return (
                              <button
                                key={out.id}
                                type="button"
                                onClick={() => handleSwitchOutlet(out.id)}
                                disabled={isSwitchingOutlet}
                                className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition cursor-pointer ${isSelected
                                  ? "bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300 font-semibold"
                                  : "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                                  }`}
                              >
                                <div className="flex items-center gap-2.5 truncate">
                                  <span
                                    className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/50"
                                    style={{ backgroundColor: out.themeColor }}
                                  />
                                  <div className="truncate">
                                    <div className="truncate font-semibold">{out.name}</div>
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {out.description || "Outlet f&b1621"}
                                    </div>
                                  </div>
                                </div>
                                {isSelected && (
                                  <span className="text-[#1E88E5] dark:text-sky-400 font-bold text-xs">✓</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 mb-1">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          Cabang Penugasan
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/50"
                            style={{ backgroundColor: currentOutlet?.themeColor ?? "#0284C7" }}
                          />
                          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {currentOutlet?.name ?? "Outlet Terdaftar"}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          Akses terkunci pada cabang ini. Hanya Owner yang dapat memindahkan cabang karyawan.
                        </p>
                      </div>
                    )}

                    {staff.role === "owner" && (
                      <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
                        <Link
                          href="/dashboard/cabang"
                          onClick={() => setOutletMenuOpen(false)}
                          className="flex items-center justify-center gap-1.5 w-full rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
                        >
                          <Settings className="h-3.5 w-3.5" />
                          <span>Setting Outlet &amp; Detail Usaha</span>
                        </Link>
                      </div>
                    )}

                    <div className="pt-1 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setOutletMenuOpen(false);
                          setCurrentPw("");
                          setNextPw("");
                          setConfirmNextPw("");
                          setPasswordModalOpen(true);
                        }}
                        className="flex items-center justify-center gap-1.5 w-full rounded-xl text-[#1B5E86] dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 py-2 text-xs font-semibold transition cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Ganti Kata Sandi Saya</span>
                      </button>

                      <form action={logoutAction}>
                        <button
                          type="submit"
                          className="flex items-center justify-center gap-1.5 w-full rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 py-2 text-xs font-semibold transition cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span>Keluar dari Akun</span>
                        </button>
                      </form>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Modal Ganti Kata Sandi Mandiri oleh Staf */}
        {passwordModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#1E88E5]" />
                  <span>Ganti Kata Sandi</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Tutup modal"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (nextPw.length < 8) {
                    toast.error("Kata sandi baru minimal 8 karakter.");
                    return;
                  }
                  if (nextPw !== confirmNextPw) {
                    toast.error("Konfirmasi kata sandi baru tidak cocok.");
                    return;
                  }
                  startPwTransition(async () => {
                    const res = await changeOwnPasswordAction({
                      currentPassword: currentPw,
                      newPassword: nextPw,
                    });
                    if (!res.ok) {
                      toast.error(res.message);
                      return;
                    }
                    toast.success(res.message);
                    setPasswordModalOpen(false);
                  });
                }}
                className="space-y-3"
              >
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kata Sandi Saat Ini
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    placeholder="Masukkan kata sandi lama"
                    className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Kata Sandi Baru
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={nextPw}
                    onChange={(e) => setNextPw(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ulangi Kata Sandi Baru
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmNextPw}
                    onChange={(e) => setConfirmNextPw(e.target.value)}
                    placeholder="Ketik ulang kata sandi baru"
                    className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPasswordModalOpen(false)}
                    className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingPw}
                    className="h-10 rounded-lg bg-[#1E88E5] hover:bg-[#1976D2] px-4 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                  >
                    {isUpdatingPw ? "Menyimpan..." : "Simpan Kata Sandi"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Content View */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-2.5 sm:p-4 lg:p-6 print:max-w-none print:p-0">
          {badges.incoming_warehouse_transfers > 0 &&
            pathname !== "/dashboard/transfer-stok" &&
            !isHoldingMode &&
            canRoleAccessPathname(
              staff.role,
              "/dashboard/transfer-stok",
              staff.customPermissions
            ) && (
              <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-amber-950 dark:text-amber-100 shadow-xs print:hidden">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
                  <BellRing className="h-5 w-5 text-amber-600 shrink-0" />
                  <span>
                    Ada {badges.incoming_warehouse_transfers} kiriman barang masuk menunggu konfirmasi Terima / Tolak di outlet ini.
                  </span>
                </div>
                <Link
                  href="/dashboard/transfer-stok"
                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-amber-600 hover:bg-amber-700 px-4 text-xs font-extrabold text-white shrink-0"
                >
                  Konfirmasi Sekarang
                </Link>
              </div>
            )}

          {(badges.pending_central_requests > 0 ||
            badges.incoming_central_transfers > 0) &&
            (pathname.startsWith("/dashboard/gudang-umum") || isHoldingMode) &&
            pathname !== "/dashboard/gudang-umum/distribusi" &&
            hasUserPermission(
              staff.role,
              staff.customPermissions,
              "gudang_umum"
            ) && (
              <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-2xl border border-sky-300 bg-sky-50 dark:bg-sky-950/50 px-4 py-3 text-sky-950 dark:text-sky-100 shadow-xs print:hidden">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
                  <Warehouse className="h-5 w-5 text-sky-600 shrink-0" />
                  <span>
                    Gudang Umum:{" "}
                    {badges.pending_central_requests > 0
                      ? `${badges.pending_central_requests} request barang outlet`
                      : ""}
                    {badges.pending_central_requests > 0 &&
                      badges.incoming_central_transfers > 0
                      ? " & "
                      : ""}
                    {badges.incoming_central_transfers > 0
                      ? `${badges.incoming_central_transfers} retur barang masuk`
                      : ""}{" "}
                    menunggu diproses.
                  </span>
                </div>
                <Link
                  href="/dashboard/gudang-umum/distribusi"
                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#0284C7] hover:bg-[#0369a1] px-4 text-xs font-extrabold text-white shrink-0"
                >
                  Buka Distribusi Pusat
                </Link>
              </div>
            )}

          {children}
        </main>
      </div>
    </div>
  );
}
