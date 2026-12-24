import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildArchivedStaffEmail,
  canOwnerAccessWithoutOutlet,
  canRoleAccessPathname,
  getDefaultRouteForRole,
  hasUserPermission,
  isPublicPathname,
  validateStaffDeletion,
} from "../auth.ts";

describe("src/lib/auth.ts", () => {
  it("mengembalikan rute default yang tepat untuk setiap role", () => {
    assert.equal(getDefaultRouteForRole("owner"), "/dashboard");
    assert.equal(getDefaultRouteForRole("cashier"), "/kasir");
    assert.equal(getDefaultRouteForRole("warehouse"), "/dashboard/gudang-umum");
    assert.equal(getDefaultRouteForRole("kitchen"), "/dapur");
    assert.equal(getDefaultRouteForRole("waiter"), "/antar");
  });

  it("mengizinkan rute publik (/, /profil, /faq, /ketentuan-refund, /syarat-ketentuan, /kontak, /m/[token], /login, /reset-password) tanpa login", () => {
    assert.equal(isPublicPathname("/"), true);
    assert.equal(isPublicPathname("/profil"), true);
    assert.equal(isPublicPathname("/faq"), true);
    assert.equal(isPublicPathname("/ketentuan-refund"), true);
    assert.equal(isPublicPathname("/syarat-ketentuan"), true);
    assert.equal(isPublicPathname("/kontak"), true);
    assert.equal(isPublicPathname("/demo"), true);
    assert.equal(isPublicPathname("/demo/checkout"), true);
    assert.equal(isPublicPathname("/m/abc123token"), true);
    assert.equal(isPublicPathname("/login"), true);
    assert.equal(isPublicPathname("/reset-password"), true);
    assert.equal(isPublicPathname("/auth/callback"), true);
    assert.equal(isPublicPathname("/kasir"), false);
  });

  it("membatasi akses rute berdasarkan role sesuai Bagian 3 PRD", () => {
    // Owner bisa mengakses semua layar
    assert.equal(canRoleAccessPathname("owner", "/dashboard"), true);
    assert.equal(canRoleAccessPathname("owner", "/dashboard/inventory/tambah"), true);
    assert.equal(canRoleAccessPathname("owner", "/dashboard/produk"), true);
    assert.equal(canRoleAccessPathname("owner", "/kasir"), true);
    assert.equal(canRoleAccessPathname("owner", "/order-manual"), true);
    assert.equal(canRoleAccessPathname("owner", "/dapur"), true);
    assert.equal(canRoleAccessPathname("owner", "/antar"), true);

    // Kasir dapat mengakses /kasir, /order-manual, /struk/*, /dashboard/transaksi, /dashboard/printer, dan Daftar Menu & Kategori (/dashboard/produk, /dashboard/kategori),
    // namun tetap diblokir dari pengaturan cabang/meja/landing-page, dashboard analitik, dan laporan keuangan laba rugi.
    assert.equal(canRoleAccessPathname("cashier", "/kasir"), true);
    assert.equal(canRoleAccessPathname("cashier", "/closing-shift"), true);
    assert.equal(canRoleAccessPathname("cashier", "/closing-shift/kas"), true);
    assert.equal(canRoleAccessPathname("cashier", "/closing-shift/pemasukan"), true);
    assert.equal(canRoleAccessPathname("cashier", "/closing-shift/pengeluaran"), true);
    assert.equal(canRoleAccessPathname("cashier", "/closing-shift/pembukuan"), true);
    assert.equal(canRoleAccessPathname("cashier", "/closing-shift/pembatalan"), true);
    assert.equal(canRoleAccessPathname("cashier", "/order-manual"), true);
    assert.equal(canRoleAccessPathname("cashier", "/struk/ord-1"), true);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/transaksi"), true);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/printer"), true);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/produk"), true);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/kategori"), true);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/keuangan"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/audit"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/staf"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/meja"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/landing-page"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/cabang"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/pengaturan"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dapur"), false);
    assert.equal(canRoleAccessPathname("cashier", "/antar"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/inventory"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/transfer-stok"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/request-barang"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/supplier"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/opname"), true);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/waste"), false);
    assert.equal(canRoleAccessPathname("cashier", "/dashboard/gudang-umum"), false);

    // Staff Gudang (role warehouse) hanya melihat Gudang Umum (Pusat), tidak bisa membuka Inventori Outlet
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum/kategori"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum/supplier"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum/po"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum/distribusi"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum/opname"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/gudang-umum/kartu-stok"), true);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/inventory"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/inventory/tambah"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/opname"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/waste"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/supplier"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/transfer-stok"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/request-barang"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/produk"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/kategori"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard/printer"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dashboard"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/kasir"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/closing-shift"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/dapur"), false);
    assert.equal(canRoleAccessPathname("warehouse", "/antar"), false);

    // Dapur hanya bisa mengakses /dapur dan cetak tiket /dapur/struk/*
    assert.equal(canRoleAccessPathname("kitchen", "/dapur"), true);
    assert.equal(canRoleAccessPathname("kitchen", "/dapur/struk/ord-1"), true);
    assert.equal(canRoleAccessPathname("kitchen", "/kasir"), false);
    assert.equal(canRoleAccessPathname("kitchen", "/closing-shift"), false);
    assert.equal(canRoleAccessPathname("kitchen", "/struk/ord-1"), false);
    assert.equal(canRoleAccessPathname("kitchen", "/dashboard/produk"), false);
    assert.equal(canRoleAccessPathname("kitchen", "/dashboard/printer"), false);
    assert.equal(canRoleAccessPathname("kitchen", "/dashboard"), false);
    assert.equal(canRoleAccessPathname("kitchen", "/antar"), false);

    // Pelayan hanya bisa mengakses /antar
    assert.equal(canRoleAccessPathname("waiter", "/antar"), true);
    assert.equal(canRoleAccessPathname("waiter", "/kasir"), false);
    assert.equal(canRoleAccessPathname("waiter", "/dapur"), false);
    assert.equal(canRoleAccessPathname("waiter", "/dashboard/produk"), false);
    assert.equal(canRoleAccessPathname("waiter", "/dashboard/printer"), false);
    assert.equal(canRoleAccessPathname("waiter", "/dashboard"), false);
  });

  it("membatasi owner tanpa outlet aktif (Holding Mode) ke Beranda, Laporan, Setting Outlet, dan Akses & Keamanan", () => {
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/keuangan"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/keuangan/detail"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/transaksi"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/cabang"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/cabang/edit"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/printer"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/pengaturan-utama"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/staf"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/audit"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/gudang-umum"), true);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/gudang-umum/kartu-stok"), true);

    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/produk"), false);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/inventory"), false);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/inventory/tambah"), false);
    assert.equal(canOwnerAccessWithoutOutlet("/dashboard/pengaturan"), false);
    assert.equal(canOwnerAccessWithoutOutlet("/kasir"), false);
    assert.equal(canOwnerAccessWithoutOutlet("/dapur"), false);
    assert.equal(canOwnerAccessWithoutOutlet("/antar"), false);
  });

  it("mendukung custom per-user permissions ketika staf dipromosikan", () => {
    // Kasir baru (default) punya izin kasir, menu_kedai, & transaksi namun TIDAK punya izin keuangan/dapur/antar/pengaturan kecuali dipromosikan
    assert.equal(hasUserPermission("cashier", null, "kasir"), true);
    assert.equal(hasUserPermission("cashier", null, "menu_kedai"), true);
    assert.equal(hasUserPermission("cashier", null, "transaksi"), true);
    assert.equal(hasUserPermission("cashier", null, "keuangan"), false);
    assert.equal(hasUserPermission("cashier", null, "pengaturan"), false);
    assert.equal(hasUserPermission("cashier", null, "dapur"), false);
    assert.equal(hasUserPermission("cashier", null, "antar"), false);
    assert.equal(hasUserPermission("cashier", null, "inventory"), false);
    assert.equal(hasUserPermission("cashier", null, "inventory_opname"), true);
    assert.equal(hasUserPermission("cashier", null, "opname_waste"), false);
    assert.equal(hasUserPermission("cashier", null, "supplier_po"), false);
    assert.equal(hasUserPermission("cashier", null, "gudang_umum"), false);
    assert.equal(hasUserPermission("warehouse", null, "inventory"), false);
    assert.equal(hasUserPermission("warehouse", null, "inventory_opname"), false);
    assert.equal(hasUserPermission("warehouse", null, "opname_waste"), false);
    assert.equal(hasUserPermission("warehouse", null, "supplier_po"), false);
    assert.equal(hasUserPermission("warehouse", null, "gudang_umum"), true);
    assert.equal(hasUserPermission("warehouse", null, "gudang_min_stock"), true);
    assert.equal(hasUserPermission("warehouse", null, "gudang_restok_alert"), true);
    assert.equal(hasUserPermission("warehouse", null, "gudang_kategori"), true);
    assert.equal(hasUserPermission("warehouse", null, "gudang_supplier"), true);
    assert.equal(hasUserPermission("warehouse", null, "gudang_po"), true);

    // Owner bisa mengaktifkan izin tambahan atau membatasi izin default secara per-user
    const customCashier = {
      keuangan: true,
      opname_waste: true,
      inventory: true,
      gudang_umum: true,
      order_manual: false,
      transaksi: false,
    };
    assert.equal(
      canRoleAccessPathname("cashier", "/dashboard/inventory", customCashier),
      true
    );
    assert.equal(
      canRoleAccessPathname("cashier", "/dashboard/gudang-umum", customCashier),
      true
    );
    assert.equal(
      canRoleAccessPathname("cashier", "/dashboard/keuangan", customCashier),
      true
    );
    assert.equal(
      canRoleAccessPathname("cashier", "/dashboard/opname", customCashier),
      true
    );
    assert.equal(
      canRoleAccessPathname("cashier", "/order-manual", customCashier),
      false
    );
    assert.equal(
      canRoleAccessPathname("cashier", "/dashboard/transaksi", customCashier),
      false
    );
    assert.equal(
      canRoleAccessPathname("cashier", "/kasir", customCashier),
      true
    );
    assert.equal(
      hasUserPermission("cashier", { dapur: true, antar: true }, "dapur"),
      true
    );
  });

  it("menolak hapus akun sendiri atau satu-satunya Owner aktif, dan mengizinkan hapus staf tidak terpakai", () => {
    const selfRes = validateStaffDeletion({
      targetUserId: "owner-1",
      currentOwnerId: "owner-1",
      targetRole: "owner",
      targetIsActive: true,
      activeOwnerCount: 2,
    });
    assert.equal(selfRes.ok, false);

    const lastOwnerRes = validateStaffDeletion({
      targetUserId: "owner-2",
      currentOwnerId: "owner-1",
      targetRole: "owner",
      targetIsActive: true,
      activeOwnerCount: 1,
    });
    assert.equal(lastOwnerRes.ok, false);

    const validCashierRes = validateStaffDeletion({
      targetUserId: "cashier-1",
      currentOwnerId: "owner-1",
      targetRole: "cashier",
      targetIsActive: true,
      activeOwnerCount: 1,
    });
    assert.equal(validCashierRes.ok, true);

    assert.equal(
      buildArchivedStaffEmail("a1b2c3d4-9999", 1700000000000),
      "deleted-a1b2c3d4-1700000000000@archived.fnb1621.local"
    );
  });
});

