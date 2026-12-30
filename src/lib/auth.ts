import type {
  PermissionKey,
  UserCustomPermissions,
  UserRole,
} from "./types/database.ts";

/**
 * src/lib/auth.ts
 * Aturan pengalihan rute dan matriks hak akses per role & per user (PRD Bagian 3 & 5.1):
 * - owner   -> /dashboard (memiliki akses ke Dashboard + semua layar)
 * - cashier -> /kasir (memiliki akses ke Layar Kasir, Order Manual, dan Struk)
 * - kitchen -> /dapur (memiliki akses ke Layar Dapur)
 * - waiter  -> /antar (memiliki akses ke Layar Antar)
 * - Pelanggan mengakses /m/[token] tanpa login.
 */

export interface PermissionDefinition {
  key: PermissionKey;
  module: string;
  label: string;
  description: string;
}

export const PERMISSION_DEFINITIONS: ReadonlyArray<PermissionDefinition> = [
  {
    key: "dashboard",
    module: "Beranda",
    label: "Dashboard Utama",
    description: "Melihat ringkasan grafik penjualan outlet & mode Holding.",
  },
  {
    key: "stok_menu",
    module: "Beranda",
    label: "Stok Menu Outlet",
    description: "Melihat status stok ketersediaan menu kedai harian.",
  },
  {
    key: "absensi",
    module: "Absensi GPS",
    label: "Absen Masuk & Pulang Berbasis GPS",
    description: "Melakukan absensi masuk dan pulang memakai GPS tervalidasi di web maupun mobile.",
  },
  {
    key: "absensi_lokasi",
    module: "Absensi GPS",
    label: "Kelola Lokasi, Radius & Rekap Absensi",
    description: "Menambah titik lokasi GPS cabang, mengatur radius absen, memantau rekap & log keamanan GPS.",
  },
  {
    key: "keuangan",
    module: "Laporan & Akuntansi",
    label: "Pembukuan, Arus Kas, Laba Rugi & Pajak",
    description: "Mengakses Arus Kas, Jurnal Umum, Laba Rugi, Neraca & Rekap Pajak.",
  },
  {
    key: "transaksi",
    module: "Laporan & Akuntansi",
    label: "Laporan Penjualan & Riwayat Struk",
    description: "Melihat seluruh riwayat transaksi, refund & cetak ulang struk.",
  },
  {
    key: "kasir",
    module: "Kasir & Pesanan",
    label: "Layar Kasir (Verifikasi QRIS, Tunai, Split Bill & Void)",
    description: "Menerima pembayaran, split bill, revisi order pending, diskon & batal item.",
  },
  {
    key: "order_manual",
    module: "Kasir & Pesanan",
    label: "POS / Order Manual",
    description: "Membuat pesanan langsung dari kasir untuk dine-in maupun takeaway.",
  },
  {
    key: "closing_shift",
    module: "Closing Shift",
    label: "Ringkasan Shift, Kas Awal/Akhir, Penjualan & Pembatalan",
    description: "Membuka/menutup shift (kunci/buka pesanan) serta melihat ringkasan & penjualan shift.",
  },
  {
    key: "closing_bookkeeping",
    module: "Closing Shift",
    label: "Pembukuan Uang Masuk & Pembukuan Uang Keluar",
    description: "Mencatat pembukuan uang masuk dan uang keluar per shift/harian.",
  },
  {
    key: "dapur",
    module: "Kitchen & Antar",
    label: "Layar Kitchen (KDS)",
    description: "Mengelola antrean masak dapur (Baru -> Mulai Masak -> Siap Saji).",
  },
  {
    key: "antar",
    module: "Kitchen & Antar",
    label: "Layar Antar Meja",
    description: "Mengambil pesanan siap saji (READY) dan menandai sudah diantar (SERVED).",
  },
  {
    key: "menu_kedai",
    module: "Menu & Kedai",
    label: "Menu & Kedai (Daftar Menu, Stok Outlet, Harga Jual & Kategori)",
    description: "Mengelola katalog menu, jumlah barang per outlet, harga jual master, edit/hapus, & add-on.",
  },
  {
    key: "inventory",
    module: "Inventory",
    label: "Master Minimal Stok & Kartu Stok Outlet",
    description: "Mengatur batas minimal stok acuan outlet dan melihat kartu stok outlet.",
  },
  {
    key: "inventory_opname",
    module: "Inventory",
    label: "Stock Opname Outlet (Kasir & Owner)",
    description: "Melakukan input stock opname blind count & TTD Digital di menu Inventory.",
  },
  {
    key: "opname_waste",
    module: "Inventory",
    label: "Barang Rusak (Waste) Outlet",
    description: "Melakukan pencatatan barang rusak (waste) outlet.",
  },
  {
    key: "inventory_transfer",
    module: "Inventory",
    label: "Konfirmasi & Mutasi Barang Outlet",
    description: "Melihat daftar stok kiriman dari Gudang Umum, klik Terima/Tolak, & riwayat mutasi.",
  },
  {
    key: "inventory_request",
    module: "Inventory",
    label: "Request Barang ke Gudang Umum",
    description: "Melihat stok outlet di bawah minimal stok dan mengajukan request ke Gudang Umum.",
  },
  {
    key: "gudang_umum",
    module: "Gudang Umum (Pusat)",
    label: "Master Barang & Pemetaan Outlet (Toleransi %)",
    description: "Mengelola master barang Gudang Pusat, harga, toleransi rugi, & pemetaan outlet.",
  },
  {
    key: "gudang_min_stock",
    module: "Gudang Umum (Pusat)",
    label: "Master Minimal Stok Gudang Umum",
    description: "Mengatur batas minimal dan maksimal stok barang Gudang Umum (Pusat).",
  },
  {
    key: "gudang_restok_alert",
    module: "Gudang Umum (Pusat)",
    label: "Restok Alert Gudang Umum",
    description: "Memantau stok barang Gudang Umum yang berada di bawah batas minimal.",
  },
  {
    key: "gudang_kategori",
    module: "Gudang Umum (Pusat)",
    label: "Master Kategori Barang (Gudang Umum)",
    description: "Mengelola master kategori khusus barang & supplier Gudang Pusat.",
  },
  {
    key: "gudang_supplier",
    module: "Gudang Umum (Pusat)",
    label: "Master Supplier Gudang Umum",
    description: "Mengelola daftar master supplier Gudang Pusat & termin pembayarannya.",
  },
  {
    key: "gudang_po",
    module: "Gudang Umum (Pusat)",
    label: "PO Masuk Gudang Umum",
    description: "Membuat PO pembelian, penerimaan barang masuk ke Gudang Pusat, & pelunasan.",
  },
  {
    key: "gudang_distribusi",
    module: "Gudang Umum (Pusat)",
    label: "Mutasi Kirim & Proses Request Outlet",
    description: "Mengirim mutasi ke outlet & memproses request barang dari outlet.",
  },
  {
    key: "gudang_opname",
    module: "Gudang Umum (Pusat)",
    label: "SO Gudang Umum",
    description: "Melakukan Stock Opname di Gudang Umum (Pusat).",
  },
  {
    key: "gudang_kartu_stok",
    module: "Gudang Umum (Pusat)",
    label: "Kartu Stok Gudang Umum",
    description: "Melihat kartu mutasi stok Gudang Umum (Pusat).",
  },
  {
    key: "pengaturan",
    module: "Pengaturan",
    label: "Pengaturan Pajak, QRIS, Meja QR, Printer & Cabang",
    description: "Mengubah profil cabang, printer, meja QR, landing page, pajak/service, QRIS, & notifikasi.",
  },
  {
    key: "staf_audit",
    module: "Akses & Keamanan",
    label: "Kelola Staf, Hak Akses & Jejak Audit",
    description: "Mengelola akun staf, hak akses per user, dan meninjau jejak audit.",
  },
];

export const ALL_PERMISSION_KEYS: ReadonlyArray<PermissionKey> =
  PERMISSION_DEFINITIONS.map((p) => p.key);

export const ROLE_DEFAULT_PERMISSIONS: Record<
  UserRole,
  Readonly<Record<PermissionKey, boolean>>
> = {
  owner: {
    dashboard: true,
    stok_menu: true,
    absensi: true,
    absensi_lokasi: true,
    keuangan: true,
    transaksi: true,
    kasir: true,
    order_manual: true,
    closing_shift: true,
    closing_bookkeeping: true,
    closing_so: true,
    dapur: true,
    antar: true,
    menu_kedai: true,
    inventory: true,
    inventory_opname: true,
    opname_waste: true,
    inventory_transfer: true,
    inventory_request: true,
    supplier_po: true,
    gudang_umum: true,
    gudang_min_stock: true,
    gudang_restok_alert: true,
    gudang_kategori: true,
    gudang_supplier: true,
    gudang_po: true,
    gudang_distribusi: true,
    gudang_opname: true,
    gudang_kartu_stok: true,
    pengaturan: true,
    staf_audit: true,
  },
  cashier: {
    dashboard: false,
    stok_menu: true,
    absensi: true,
    absensi_lokasi: false,
    keuangan: false,
    transaksi: true,
    kasir: true,
    order_manual: true,
    closing_shift: true,
    closing_bookkeeping: true,
    closing_so: false,
    dapur: false,
    antar: false,
    menu_kedai: true,
    inventory: false,
    inventory_opname: true,
    opname_waste: false,
    inventory_transfer: false,
    inventory_request: false,
    supplier_po: false,
    gudang_umum: false,
    gudang_min_stock: false,
    gudang_restok_alert: false,
    gudang_kategori: false,
    gudang_supplier: false,
    gudang_po: false,
    gudang_distribusi: false,
    gudang_opname: false,
    gudang_kartu_stok: false,
    pengaturan: false,
    staf_audit: false,
  },
  warehouse: {
    dashboard: false,
    stok_menu: false,
    absensi: true,
    absensi_lokasi: false,
    keuangan: false,
    transaksi: false,
    kasir: false,
    order_manual: false,
    closing_shift: false,
    closing_bookkeeping: false,
    closing_so: false,
    dapur: false,
    antar: false,
    menu_kedai: false,
    inventory: false,
    inventory_opname: false,
    opname_waste: false,
    inventory_transfer: false,
    inventory_request: false,
    supplier_po: false,
    gudang_umum: true,
    gudang_min_stock: true,
    gudang_restok_alert: true,
    gudang_kategori: true,
    gudang_supplier: true,
    gudang_po: true,
    gudang_distribusi: true,
    gudang_opname: true,
    gudang_kartu_stok: true,
    pengaturan: false,
    staf_audit: false,
  },
  kitchen: {
    dashboard: false,
    stok_menu: false,
    absensi: true,
    absensi_lokasi: false,
    keuangan: false,
    transaksi: false,
    kasir: false,
    order_manual: false,
    closing_shift: false,
    closing_bookkeeping: false,
    closing_so: false,
    dapur: true,
    antar: false,
    menu_kedai: false,
    inventory: false,
    inventory_opname: false,
    opname_waste: false,
    inventory_transfer: false,
    inventory_request: false,
    supplier_po: false,
    gudang_umum: false,
    gudang_min_stock: false,
    gudang_restok_alert: false,
    gudang_kategori: false,
    gudang_supplier: false,
    gudang_po: false,
    gudang_distribusi: false,
    gudang_opname: false,
    gudang_kartu_stok: false,
    pengaturan: false,
    staf_audit: false,
  },
  waiter: {
    dashboard: false,
    stok_menu: false,
    absensi: true,
    absensi_lokasi: false,
    keuangan: false,
    transaksi: false,
    kasir: false,
    order_manual: false,
    closing_shift: false,
    closing_bookkeeping: false,
    closing_so: false,
    dapur: false,
    antar: true,
    menu_kedai: false,
    inventory: false,
    inventory_opname: false,
    opname_waste: false,
    inventory_transfer: false,
    inventory_request: false,
    supplier_po: false,
    gudang_umum: false,
    gudang_min_stock: false,
    gudang_restok_alert: false,
    gudang_kategori: false,
    gudang_supplier: false,
    gudang_po: false,
    gudang_distribusi: false,
    gudang_opname: false,
    gudang_kartu_stok: false,
    pengaturan: false,
    staf_audit: false,
  },
};

export function sanitizeCustomPermissions(
  raw: unknown
): UserCustomPermissions | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const source = raw as Record<string, unknown>;
  const cleaned: UserCustomPermissions = {};
  let hasEntry = false;
  for (const key of ALL_PERMISSION_KEYS) {
    if (typeof source[key] === "boolean") {
      cleaned[key] = source[key];
      hasEntry = true;
    }
  }
  return hasEntry ? cleaned : null;
}

const LEGACY_PERMISSION_FALLBACK: Partial<
  Record<PermissionKey, PermissionKey>
> = {
  stok_menu: "dashboard",
  closing_shift: "kasir",
  closing_bookkeeping: "kasir",
  closing_so: "kasir",
  inventory_opname: "opname_waste",
  inventory_transfer: "inventory",
  inventory_request: "inventory",
  gudang_min_stock: "gudang_umum",
  gudang_restok_alert: "gudang_umum",
  gudang_kategori: "gudang_umum",
  gudang_supplier: "gudang_umum",
  gudang_po: "gudang_umum",
  gudang_distribusi: "gudang_umum",
  gudang_opname: "gudang_umum",
  gudang_kartu_stok: "gudang_umum",
};

export function hasUserPermission(
  role: UserRole,
  customPermissions: UserCustomPermissions | null | undefined,
  permission: PermissionKey
): boolean {
  if (role === "owner") {
    return true;
  }
  if (customPermissions && typeof customPermissions[permission] === "boolean") {
    return customPermissions[permission];
  }
  const legacyParent = LEGACY_PERMISSION_FALLBACK[permission];
  if (
    legacyParent &&
    customPermissions &&
    typeof customPermissions[legacyParent] === "boolean"
  ) {
    return customPermissions[legacyParent];
  }
  return ROLE_DEFAULT_PERMISSIONS[role][permission];
}

export function getEffectivePermissions(
  role: UserRole,
  customPermissions?: UserCustomPermissions | null
): Record<PermissionKey, boolean> {
  const result = {} as Record<PermissionKey, boolean>;
  for (const key of ALL_PERMISSION_KEYS) {
    result[key] = hasUserPermission(role, customPermissions, key);
  }
  return result;
}

export function getRequiredPermissionForPathname(
  pathname: string
): PermissionKey | null {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (normalized === "/absensi" || normalized.startsWith("/absensi/")) {
    return "absensi";
  }
  if (
    normalized === "/kasir" ||
    normalized.startsWith("/kasir/") ||
    normalized.startsWith("/struk/")
  ) {
    return "kasir";
  }
  if (
    normalized === "/closing-shift/pembukuan" ||
    normalized.startsWith("/closing-shift/pembukuan-")
  ) {
    return "closing_bookkeeping";
  }
  if (normalized === "/closing-shift/so-shift") {
    return "closing_so";
  }
  if (
    normalized === "/closing-shift" ||
    normalized.startsWith("/closing-shift/")
  ) {
    return "closing_shift";
  }
  if (
    normalized === "/order-manual" ||
    normalized.startsWith("/order-manual/")
  ) {
    return "order_manual";
  }
  if (normalized === "/dapur" || normalized.startsWith("/dapur/")) {
    return "dapur";
  }
  if (normalized === "/antar" || normalized.startsWith("/antar/")) {
    return "antar";
  }
  if (
    normalized === "/dashboard/stok-menu" ||
    normalized.startsWith("/dashboard/stok-menu/")
  ) {
    return "stok_menu";
  }
  if (
    normalized === "/dashboard/keuangan" ||
    normalized.startsWith("/dashboard/keuangan/")
  ) {
    return "keuangan";
  }
  if (
    normalized === "/dashboard/transaksi" ||
    normalized.startsWith("/dashboard/transaksi/")
  ) {
    return "transaksi";
  }
  if (
    normalized === "/dashboard/produk" ||
    normalized.startsWith("/dashboard/produk/") ||
    normalized === "/dashboard/kategori" ||
    normalized.startsWith("/dashboard/kategori/")
  ) {
    return "menu_kedai";
  }
  if (
    normalized === "/dashboard/transfer-stok" ||
    normalized.startsWith("/dashboard/transfer-stok/")
  ) {
    return "inventory_transfer";
  }
  if (
    normalized === "/dashboard/request-barang" ||
    normalized.startsWith("/dashboard/request-barang/")
  ) {
    return "inventory_request";
  }
  if (
    normalized === "/dashboard/inventory" ||
    normalized.startsWith("/dashboard/inventory/")
  ) {
    return "inventory";
  }
  if (
    normalized === "/dashboard/opname" ||
    normalized.startsWith("/dashboard/opname/")
  ) {
    return "inventory_opname";
  }
  if (
    normalized === "/dashboard/waste" ||
    normalized.startsWith("/dashboard/waste/")
  ) {
    return "opname_waste";
  }
  if (
    normalized === "/dashboard/gudang-umum/min-stok" ||
    normalized.startsWith("/dashboard/gudang-umum/min-stok/")
  ) {
    return "gudang_min_stock";
  }
  if (
    normalized === "/dashboard/gudang-umum/restok-alert" ||
    normalized.startsWith("/dashboard/gudang-umum/restok-alert/")
  ) {
    return "gudang_restok_alert";
  }
  if (
    normalized === "/dashboard/gudang-umum/kategori" ||
    normalized.startsWith("/dashboard/gudang-umum/kategori/")
  ) {
    return "gudang_kategori";
  }
  if (
    normalized === "/dashboard/gudang-umum/supplier" ||
    normalized.startsWith("/dashboard/gudang-umum/supplier/")
  ) {
    return "gudang_supplier";
  }
  if (
    normalized === "/dashboard/gudang-umum/po" ||
    normalized.startsWith("/dashboard/gudang-umum/po/")
  ) {
    return "gudang_po";
  }
  if (
    normalized === "/dashboard/gudang-umum/distribusi" ||
    normalized.startsWith("/dashboard/gudang-umum/distribusi/")
  ) {
    return "gudang_distribusi";
  }
  if (
    normalized === "/dashboard/gudang-umum/opname" ||
    normalized.startsWith("/dashboard/gudang-umum/opname/")
  ) {
    return "gudang_opname";
  }
  if (
    normalized === "/dashboard/gudang-umum/kartu-stok" ||
    normalized.startsWith("/dashboard/gudang-umum/kartu-stok/")
  ) {
    return "gudang_kartu_stok";
  }
  if (
    normalized === "/dashboard/gudang-umum" ||
    normalized.startsWith("/dashboard/gudang-umum/")
  ) {
    return "gudang_umum";
  }
  if (
    normalized === "/dashboard/supplier" ||
    normalized.startsWith("/dashboard/supplier/")
  ) {
    return "supplier_po";
  }
  if (
    normalized === "/dashboard/cabang" ||
    normalized.startsWith("/dashboard/cabang/") ||
    normalized === "/dashboard/printer" ||
    normalized.startsWith("/dashboard/printer/") ||
    normalized === "/dashboard/meja" ||
    normalized.startsWith("/dashboard/meja/") ||
    normalized === "/dashboard/landing-page" ||
    normalized.startsWith("/dashboard/landing-page/") ||
    normalized === "/dashboard/pengaturan" ||
    normalized.startsWith("/dashboard/pengaturan/") ||
    normalized === "/dashboard/pengaturan-utama" ||
    normalized.startsWith("/dashboard/pengaturan-utama/")
  ) {
    return "pengaturan";
  }
  if (
    normalized === "/dashboard/staf" ||
    normalized.startsWith("/dashboard/staf/") ||
    normalized === "/dashboard/audit" ||
    normalized.startsWith("/dashboard/audit/")
  ) {
    return "staf_audit";
  }
  if (normalized === "/dashboard" || normalized.startsWith("/dashboard/")) {
    return "dashboard";
  }

  return null;
}

export const ROLE_LABELS_ID: Record<UserRole, string> = {
  owner: "Owner",
  cashier: "Kasir",
  warehouse: "Staff Gudang",
  kitchen: "Kitchen",
  waiter: "Pelayan",
};

export const ROLE_DEFAULT_ROUTE: Record<UserRole, string> = {
  owner: "/dashboard",
  cashier: "/kasir",
  warehouse: "/dashboard/gudang-umum",
  kitchen: "/dapur",
  waiter: "/antar",
};

export interface StaffNavItem {
  href: string;
  label: string;
  icon?: string;
  badgeKey?: "pending_orders" | "pending_opnames" | "pending_transfers" | "low_stock";
  allowedRoles: ReadonlyArray<UserRole>;
}

export const STAFF_NAV_ITEMS: ReadonlyArray<StaffNavItem> = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: "📊",
    allowedRoles: ["owner"],
  },
  {
    href: "/absensi",
    label: "Absensi GPS",
    icon: "📍",
    allowedRoles: ["owner", "cashier", "warehouse", "kitchen", "waiter"],
  },
  {
    href: "/dashboard/transaksi",
    label: "Laporan Penjualan & Struk",
    icon: "🧾",
    allowedRoles: ["owner", "cashier"],
  },
  {
    href: "/dashboard/keuangan",
    label: "Laporan Keuangan",
    icon: "💰",
    allowedRoles: ["owner"],
  },
  {
    href: "/kasir",
    label: "Pesanan Meja & Kasir",
    icon: "📱",
    badgeKey: "pending_orders",
    allowedRoles: ["owner", "cashier"],
  },
  {
    href: "/order-manual",
    label: "POS / Order Manual",
    icon: "🛒",
    allowedRoles: ["owner", "cashier"],
  },
  {
    href: "/dapur",
    label: "Kitchen Display (KDS)",
    icon: "🍳",
    allowedRoles: ["owner", "kitchen"],
  },
  {
    href: "/antar",
    label: "Layar Antar Meja",
    icon: "🍽️",
    allowedRoles: ["owner", "waiter"],
  },
  {
    href: "/dashboard/inventory",
    label: "Inventory Bahan Baku",
    icon: "📦",
    badgeKey: "low_stock",
    allowedRoles: ["owner", "warehouse", "cashier"],
  },
  {
    href: "/dashboard/opname",
    label: "Stock Opname",
    icon: "🔍",
    badgeKey: "pending_opnames",
    allowedRoles: ["owner", "warehouse"],
  },
  {
    href: "/dashboard/transfer-stok",
    label: "Transfer Stok",
    icon: "🚚",
    badgeKey: "pending_transfers",
    allowedRoles: ["owner", "warehouse", "cashier"],
  },
  {
    href: "/dashboard/waste",
    label: "Waste Tracking",
    icon: "🗑️",
    allowedRoles: ["owner", "warehouse"],
  },
  {
    href: "/dashboard/supplier",
    label: "Supplier & PO",
    icon: "🏭",
    allowedRoles: ["owner", "warehouse", "cashier"],
  },
  {
    href: "/dashboard/produk",
    label: "Daftar Menu & Kategori",
    icon: "🍽️",
    allowedRoles: ["owner", "cashier"],
  },
];

export function getDefaultRouteForRole(role: UserRole): string {
  return ROLE_DEFAULT_ROUTE[role];
}

export function isPublicPathname(pathname: string): boolean {
  if (pathname === "/") {
    return true;
  }
  if (pathname === "/profil" || pathname.startsWith("/profil/")) {
    return true;
  }
  if (pathname === "/faq" || pathname.startsWith("/faq/")) {
    return true;
  }
  if (
    pathname === "/ketentuan-refund" ||
    pathname.startsWith("/ketentuan-refund/")
  ) {
    return true;
  }
  if (
    pathname === "/syarat-ketentuan" ||
    pathname.startsWith("/syarat-ketentuan/")
  ) {
    return true;
  }
  if (pathname === "/kontak" || pathname.startsWith("/kontak/")) {
    return true;
  }
  if (pathname === "/demo" || pathname.startsWith("/demo/")) {
    return true;
  }
  if (pathname === "/login" || pathname.startsWith("/login/")) {
    return true;
  }
  if (
    pathname === "/reset-password" ||
    pathname.startsWith("/reset-password/")
  ) {
    return true;
  }
  if (pathname.startsWith("/auth/")) {
    return true;
  }
  if (pathname.startsWith("/m/")) {
    return true;
  }
  return false;
}

/**
 * Rute yang boleh diakses Owner saat belum masuk ke salah satu outlet (Mode Holding):
 * - /dashboard (pilihan outlet & grafik penjualan per bulan tiap outlet)
 * - /dashboard/keuangan (laporan keuangan & laba rugi konsolidasi / per outlet)
 * - /dashboard/transaksi (laporan penjualan & struk konsolidasi / per outlet)
 * - /dashboard/cabang (Setting Outlet: nama outlet, logo outlet, detail outlet)
 * - /dashboard/staf (kelola staf & hak akses lintas cabang)
 * - /dashboard/audit (jejak audit sistem konsolidasi / per outlet)
 */
export function canOwnerAccessWithoutOutlet(pathname: string): boolean {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (
    normalized === "/dashboard" ||
    normalized === "/absensi" ||
    normalized.startsWith("/absensi/") ||
    normalized === "/dashboard/keuangan" ||
    normalized.startsWith("/dashboard/keuangan/") ||
    normalized === "/dashboard/transaksi" ||
    normalized.startsWith("/dashboard/transaksi/") ||
    normalized === "/dashboard/cabang" ||
    normalized.startsWith("/dashboard/cabang/") ||
    normalized === "/dashboard/printer" ||
    normalized.startsWith("/dashboard/printer/") ||
    normalized === "/dashboard/landing-page" ||
    normalized.startsWith("/dashboard/landing-page/") ||
    normalized === "/dashboard/pengaturan-utama" ||
    normalized.startsWith("/dashboard/pengaturan-utama/") ||
    normalized === "/dashboard/staf" ||
    normalized.startsWith("/dashboard/staf/") ||
    normalized === "/dashboard/audit" ||
    normalized.startsWith("/dashboard/audit/") ||
    normalized === "/dashboard/gudang-umum" ||
    normalized.startsWith("/dashboard/gudang-umum/")
  );
}

export function isStaffProtectedPathname(pathname: string): boolean {
  return (
    pathname === "/absensi" ||
    pathname.startsWith("/absensi/") ||
    pathname === "/kasir" ||
    pathname.startsWith("/kasir/") ||
    pathname === "/order-manual" ||
    pathname.startsWith("/order-manual/") ||
    pathname === "/dapur" ||
    pathname.startsWith("/dapur/") ||
    pathname === "/antar" ||
    pathname.startsWith("/antar/") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname.startsWith("/struk/")
  );
}

export function canRoleAccessPathname(
  role: UserRole,
  pathname: string,
  customPermissions?: UserCustomPermissions | null
): boolean {
  if (isPublicPathname(pathname)) {
    return true;
  }

  if (role === "owner") {
    return true;
  }

  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (
    normalized === "/dashboard/printer" ||
    normalized.startsWith("/dashboard/printer/")
  ) {
    return (
      hasUserPermission(role, customPermissions, "pengaturan") ||
      hasUserPermission(role, customPermissions, "kasir")
    );
  }

  const requiredPermission = getRequiredPermissionForPathname(pathname);
  if (!requiredPermission) {
    return true;
  }

  return hasUserPermission(role, customPermissions, requiredPermission);
}

export function getDefaultRouteForUser(
  role: UserRole,
  customPermissions?: UserCustomPermissions | null
): string {
  const roleDefault = ROLE_DEFAULT_ROUTE[role];
  if (canRoleAccessPathname(role, roleDefault, customPermissions)) {
    return roleDefault;
  }
  const candidates = [
    "/dashboard/gudang-umum",
    "/dashboard/gudang-umum/kategori",
    "/dashboard/gudang-umum/supplier",
    "/dashboard/gudang-umum/po",
    "/dashboard/gudang-umum/distribusi",
    "/dashboard/gudang-umum/opname",
    "/dashboard/gudang-umum/kartu-stok",
    "/kasir",
    "/order-manual",
    "/dapur",
    "/antar",
    "/dashboard/inventory",
    "/dashboard/transfer-stok",
    "/dashboard/request-barang",
    "/dashboard/opname",
    "/dashboard/supplier",
    "/dashboard",
    "/dashboard/keuangan",
    "/dashboard/transaksi",
    "/dashboard/produk",
  ];
  return (
    candidates.find((route) =>
      canRoleAccessPathname(role, route, customPermissions)
    ) ?? roleDefault
  );
}

export function getNavItemsForRole(
  role: UserRole
): ReadonlyArray<StaffNavItem> {
  return STAFF_NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}

/**
 * Memvalidasi kelayakan penghapusan (soft-delete) akun user oleh Owner.
 * Mencegah penghapusan akun milik sendiri atau satu-satunya Owner aktif.
 */
export function validateStaffDeletion(params: {
  targetUserId: string;
  currentOwnerId: string;
  targetRole: UserRole;
  targetIsActive: boolean;
  activeOwnerCount: number;
}): { ok: true } | { ok: false; message: string } {
  if (params.targetUserId === params.currentOwnerId) {
    return {
      ok: false,
      message: "Anda tidak dapat menghapus akun Owner yang sedang digunakan.",
    };
  }
  if (
    params.targetRole === "owner" &&
    params.targetIsActive &&
    params.activeOwnerCount <= 1
  ) {
    return {
      ok: false,
      message: "Minimal harus ada 1 akun Owner aktif yang tersisa.",
    };
  }
  return { ok: true };
}

/**
 * Membentuk alamat email arsip unik agar email lama staf yang dihapus
 * dapat digunakan kembali bila suatu saat dibuat akun baru.
 */
export function buildArchivedStaffEmail(
  userId: string,
  timestampMs = Date.now()
): string {
  const safePrefix = userId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 8) || "user";
  return `deleted-${safePrefix}-${timestampMs}@archived.fnb1621.local`;
}

