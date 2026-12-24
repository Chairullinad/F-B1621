# PRD: Aplikasi Mobile APK Kasir — f&b1621 (Role Kasir Tanpa Dashboard)

Versi 1.0 | 24 Desember 2026 | Acuan Pengembangan APK Android (`mobile/` — Kotlin Multiplatform / Jetpack Compose) & Backend API (`/api/mobile/*`)

---

## 1. Ringkasan Eksekutif

Dokumen ini mendefinisikan spesifikasi produk (**Product Requirements Document**) untuk **Aplikasi Mobile Android (APK) Khusus Kasir f&b1621** yang terhubung langsung ke backend Next.js (`https://f-b1621.vercel.app`) dan database **Supabase PostgreSQL**.

### Prinsip Desain Utama
1. **Khusus Hak Akses Kasir (`role = 'cashier'`), Tanpa Dashboard:**
   - Aplikasi ini dirancang fokus untuk operasional kasir di meja/konter menggunakan HP atau Tablet Android.
   - **Menu Dashboard Analitik (grafik omzet harian/bulanan, perbandingan cabang, tips bisnis, analitik pembukuan) DIHAPUS/TIDAK DITAMPILKAN** di APK, mengikuti aturan hak akses `cashier.dashboard = false` pada [auth.ts](src/lib/auth.ts).
   - Setelah login berhasil, kasir **langsung mendarat di Layar Utama Kasir (Pesanan Aktif & POS)**, bukan halaman dashboard KPI.
2. **Satu Sumber Data (Single Source of Truth) dengan Web App:**
   - Tidak membuat database terpisah. Semua menu, stok, meja, order, split payment, jurnal HPP, pembukuan shift, hingga tutup shift membaca dan menulis ke tabel **Supabase (`public.*`)** yang sama melalui API `/api/mobile/*` dengan validasi Zod di server, penguncian versi order (`version`), zona waktu **WIB (`Asia/Jakarta`)**, dan nominal **integer Rupiah**.
3. **Siap Cetak Struk Thermal Bluetooth (ESC/POS):**
   - Mendukung cetak langsung ke printer thermal Bluetooth Classic (58mm / 80mm) untuk struk pelanggan, tiket dapur/bar, dan struk rekap Closing Shift dari Android tanpa browser dialog.

---

## 2. Pengguna, Autentikasi & Matriks Hak Akses APK

### 2.1 Siapa yang Boleh Login di APK Kasir
- **Utama:** Akun dengan `profiles.role = 'cashier'` (terikat ke 1 cabang/outlet `profiles.outlet_id` dan `is_active = true`).
- **Opsional (Owner Testing):** Jika akun `owner` login ke APK, aplikasi tetap menampilkan tampilan kasir murni sesuai outlet terpilih tanpa membuka modul manajemen pusat/holding.
- **Ditolak di APK Kasir:** Akun dengan role `kitchen`, `waiter`, dan `warehouse` ditolak saat login dengan pesan *"Aplikasi ini khusus operasional Kasir. Gunakan portal web sesuai divisi Anda."*

### 2.2 Matriks Hak Akses Kasir APK (Sesuai `ROLE_DEFAULT_PERMISSIONS.cashier` minus Dashboard)

| Modul / Fitur di APK | Hak Akses Key (`auth.ts`) | Status di APK Kasir | Keterangan |
| --- | --- | --- | --- |
| **Dashboard Utama & Grafik Omzet** | `dashboard` | **DIBLOKIR (`false`)** | Dihapus dari navigasi & tidak dipanggil oleh APK |
| **Layar Pesanan Kasir (QR Meja, Open Bill, Bayar, Void)** | `kasir` | **AKTIF (`true`)** | Layar utama saat aplikasi dibuka |
| **POS / Order Manual (Dine-In & Takeaway)** | `order_manual` | **AKTIF (`true`)** | Termasuk add-on, split payment, diskon, entertain, biaya servis takeaway |
| **Closing Shift (Kas Awal/Akhir, Buka/Tutup Shift, Penjualan, Void)** | `closing_shift` | **AKTIF (`true`)** | Mengatur `outlets.is_shift_open` & simpan laporan tutup shift |
| **Pembukuan Uang Masuk & Uang Keluar Shift** | `closing_bookkeeping` | **AKTIF (`true`)** | Input kas/transfer masuk & keluar (terhubung ke Jurnal Umum & Laporan Keuangan) |
| **Riwayat Transaksi & Cetak Ulang Struk** | `transaksi` | **AKTIF (`true`)** | Lihat riwayat transaksi outlet aktif, filter harian, cetak ulang |
| **Daftar Menu, Kategori & Stok Menu Kedai** | `menu_kedai`, `stok_menu` | **AKTIF (`true`)** | Lihat/ubah status ketersediaan menu (`Habis`/`Tersedia`), edit/tambah menu outlet |
| **Stock Opname Outlet (Blind Count + TTD)** | `inventory_opname` | **AKTIF (`true`)** | Input SO fisik & tanda tangan digital (approval tetap oleh Owner di web) |
| **Request Barang ke Gudang Umum** | `inventory_request` | **AKTIF (`true`) di APK** | Cek stok outlet di bawah minimal stok & kirim request Qty ke Gudang Umum *(set `true` untuk kasir saat implementasi APK)* |
| **Terima / Tolak Kiriman Stok** | `inventory_transfer` | **AKTIF (`true`) di APK** | Lihat stok kiriman dari Gudang Umum, klik **Terima** / **Tolak (+ Alasan Wajib)**, & lihat riwayat mutasi *(set `true` untuk kasir saat implementasi APK)* |
| **Pengaturan Printer & Bluetooth Station** | `kasir` *(sinkron `printer_stations`)* | **AKTIF (`true`)** | Pairing Bluetooth per station (*Kasir, Bar, Kitchen, Checker*), test print, & auto-cetak |
| Laporan Keuangan 5 Tab (Laba Rugi, Neraca, Arus Kas, Pajak) | `keuangan` | **TIDAK ADA (`false`)** | Hanya Owner di Web |
| Layar Dapur (KDS) & Layar Antar | `dapur`, `antar` | **TIDAK ADA (`false`)** | Hanya Kitchen / Waiter |
| Inventory Lanjutan (Waste, Master Min Stok, Supplier/PO) | `opname_waste`, `inventory`, `supplier_po` | **TIDAK ADA (`false`)** | Dikelola Gudang / Owner di Web |
| Gudang Umum (Pusat), Pengaturan Cabang/Pajak/QRIS, Staf & Audit | `gudang_*`, `pengaturan`, `staf_audit` | **TIDAK ADA (`false`)** | Hanya Gudang Pusat / Owner di Web |

---

## 3. Arsitektur Navigasi Aplikasi Mobile (APK)

Karena **tidak ada halaman Dashboard**, navigasi APK menggunakan **Bottom Navigation / Drawer Ringkas** khusus Kasir:

1. **Pesanan** *(Default Landing Screen setelah Login)*
   - Sub-tab 1: **Menunggu Pembayaran** (Order QR Meja `PENDING`, klaim *Saya Sudah Bayar* QRIS, serta daftar **Open Bill** aktif dengan tombol cepat **Tambah Pesanan Open Bill**, **Bayar**, **Revisi**, **Diskon**, & **Cetak Tiket**).
   - Sub-tab 2: **Riwayat & Struk** (Transaksi lunas/batal/kedaluwarsa harian + pencarian no. order + cetak ulang struk + Void per item).
2. **Order Manual (POS)**
   - Pemilihan mode: **Makan di Tempat (Dine-In)** + Nomor Meja, atau **Bungkus (Takeaway)** + Biaya Pelayanan Takeaway (nominal Rp opsional per order, dihitung sebelum pajak).
   - Bisa bekerja sebagai **Order Baru** maupun **Mode Tambah Pesanan ke Open Bill** yang sudah ada (`appendItemsToOpenBill`).
   - Katalog menu + kategori + pencarian cepat + modal pilih **Add-on** (mis. Hot/Ice, topping).
   - Pilihan aksi keranjang: **Simpan sebagai Open Bill** (otomatis cetak tiket station jika auto-open-bill aktif) atau **Langsung Bayar** (Tunai / QRIS / Split Payment Tunai+QRIS / Entertain) → setelah bayar langsung mengarah ke detail struk & tab Riwayat.
3. **Closing Shift (Disamakan Penuh dengan Mekanisme Web)**
   - Sub-menu A: **Kas Awal, Kas Akhir & Penutup:**
     - **Status Shift Outlet (`is_shift_open`):** Indikator live *SHIFT DIBUKA* / *SHIFT DITUTUP*.
     - **Kas Awal & Buka Shift:** Form input **Modal Kas Awal (Rp)** + tombol **Simpan Kas Awal & Buka Shift (`markShiftOpen = true`)** yang menyimpan draft ke `cashier_shift_drafts` sekaligus mengaktifkan `outlets.is_shift_open = true` agar kasir & QR meja bisa menerima pesanan & Open Bill.
     - **Petugas & Rentang Waktu Shift (WIB):** Dropdown **Kasir Shift In (Masuk)** & **Kasir Shift Out (Penutup)** + tanggal/jam **Mulai Shift** & **Tutup Shift** + tombol cepat **Preset Shift (`Hari Ini 00:00–Skrg` | `Shift Pagi 07:00–15:00` | `Shift Sore 15:00–Skrg`)** + **Muat Ulang Transaksi**.
     - **Ringkasan & Rekonsiliasi Akhir:** 4 Kartu Ringkasan (*Kas Awal, Penjualan Tunai & QRIS + Split, Arus Kas Pembukuan, Ekspektasi Kas Laci*), input **Kas Akhir Aktual (Hitung Uang Fisik)**, **Catatan Penutup**, **Simpan Draft**, dan **Tutup Shift Final & Cetak Struk ESC/POS** (mengubah `outlets.is_shift_open = false` sehingga pesanan otomatis terkunci sampai shift berikutnya dibuka).
   - Sub-menu B: **Riwayat Closing Shift** (Filter rentang tanggal, lihat detail laporan tersimpan, cetak ulang struk closing `58mm`/`80mm`).
   - Sub-menu C: **Pembukuan Uang Masuk** (Input tunai laci / transfer bank masuk, edit/hapus entri manual, rekap harian).
   - Sub-menu D: **Pembukuan Uang Keluar** (Input tunai laci / transfer bank keluar dengan kategori pengeluaran shift, rekap harian).
   - Sub-menu E: **Penjualan Menu / Shift & Pembatalan/Void Item** (Ringkasan qty menu terjual pada rentang shift aktif & daftar rincian pembatalan/void).
4. **Stok, Mutasi & Printer**
   - Sub-menu A: **Stok & Daftar Menu** (Toggle *Tersedia / Habis* cepat di kasir saat item habis, lihat stok menu terhubung bahan baku).
   - Sub-menu B: **Terima / Tolak Kiriman Stok** (`warehouse_transfers` masuk ke outlet): daftar stok kiriman dari Gudang Umum yang menunggu konfirmasi + tombol **Terima** / **Tolak** *(wajib isi alasan penolakan)* + riwayat mutasi masuk dengan **filter tanggal**.
   - Sub-menu C: **Request Stok ke Gudang Umum** (`outlet_stock_requests`): daftar stok outlet *(filter default: **Di Bawah Min. Stok** vs **Semua**)*, input Qty permintaan, tombol **Request ke Gudang**, & riwayat status request (*Pending / Diproses / Ditolak*) dengan **filter tanggal**.
   - Sub-menu D: **Stock Opname Outlet** (Blind count qty fisik G/D/B + TTD Digital wajib).
   - Sub-menu E: **Setting Printer** *(juga bisa dibuka dari ikon Printer di Header)* — Mengelola station printer (`Kasir`, `Bar`, `Kitchen`, `Checker`), ukuran kertas (`58mm` / `80mm`), template struk (`standard` / `compact`), scan & binding perangkat Bluetooth Classic SPP per station, **Test Print**, serta saklar **Auto-Cetak saat Bayar** & **Auto-Cetak Tiket Open Bill**.

---

## 4. Standar Wajib UI/UX APK: Filter Tanggal Data Banyak & Pop-up Semua Action

### 4.1 Filter Tanggal & Paginasi Data Banyak (Anti-Lemot)
Seluruh layar APK Kasir yang menampilkan riwayat atau data berpotensi besar wajib memiliki kontrol standar berikut:
1. **Default Filter Tanggal Harian (`Hari Ini WIB`):** Membatasi load awal hanya hari berjalan (`toWibDateString()`) agar tampilan tetap ringan di HP/Tablet dengan ribuan data transaksi.
2. **Pemilih Rentang Tanggal (`Dari Tanggal` s/d `Sampai Tanggal` + Preset Cepat `Hari Ini` / `7 Hari` / `Bulan Ini`):** Diterapkan konsisten pada:
   - *Riwayat Transaksi & Struk* (Tab Pesanan)
   - *Riwayat Closing Shift* (Tab Closing Shift)
   - *Pembukuan Uang Masuk & Uang Keluar* (Tab Closing Shift)
   - *Penjualan Menu & Pembatalan/Void Item* (Tab Closing Shift)
   - *Riwayat Terima/Tolak Kiriman Stok* & *Riwayat Request Barang ke Gudang Umum* (Tab Stok, Mutasi & Printer)
3. **Pilihan Jumlah Baris & Paginasi:** Pilihan **Tampilkan `5 / 10 / 20 / 50 / 100` data** + tombol navigasi halaman (*Sebelumnya / Halaman X dari Y / Berikutnya*) + kolom pencarian cepat.

### 4.2 Modal Pop-up Hasil & Penjelas untuk SEMUA Action
Aplikasi Android **tidak boleh** hanya mengandalkan snackbar/toast kecil yang cepat hilang. **Setiap action** wajib memberikan umpan balik modal pop-up yang jelas dan informatif:
1. **Pop-up Konfirmasi & Penjelas Sebelum Eksekusi (untuk aksi krusial):**
   - Menjelaskan ringkas konsekuensi aksi sebelum tombol ditekan (contoh: *Bayar / Split Payment*, *Simpan Open Bill*, *Batalkan / Void Item + Alasan*, *Terima / Tolak Kiriman Stok + Alasan*, *Submit Stock Opname + TTD*, *Simpan Kas Awal & Buka Shift*, *Tutup Shift Final & Kunci Pesanan*).
2. **Pop-up BERHASIL (Ikon Centang Hijau `#16A34A`):**
   - Tampil setiap aksi sukses dengan **Judul Jelas** + **Detail Penjelasan Hasil & Efek Sistem** (contoh: *"Pembayaran Berhasil — Order #KSR-xxx lunas (Split Tunai + QRIS), stok bahan baku dipotong & struk siap cetak"*, *"Stok Diterima — Mutasi #TRF-xxx masuk ke stok outlet & harga menu disinkronkan"*, *"Request Terkirim — Permintaan stok berhasil dikirim ke Gudang Umum"*).
3. **Pop-up GAGAL / PERINGATAN (Ikon Silang Merah `#DC2626` atau Peringatan Amber `#D97706`):**
   - Menjelaskan **alasan pasti kegagalan** + **saran perbaikan** secara gamblang (contoh: *"Pembayaran Gagal — Shift kasir masih ditutup, buka Kas Awal terlebih dahulu"*, *"Tolak Mutasi Gagal — Alasan penolakan wajib diisi minimal 3 karakter"*, *"Order Berubah — Data pesanan sudah diperbarui di kasir lain, muat ulang terlebih dahulu"*).

---

## 5. Spesifikasi Fitur Detail & Alur Kasir

### 5.1 Autentikasi & Konteks Outlet
- Login memakai Email + Kata Sandi melalui Supabase Auth via `POST /api/mobile/auth/login` (`refresh` otomatis via `POST /api/mobile/auth/refresh`).
- Server mengecek `profiles` (`is_active = true`, `deleted_at IS NULL`) dan memblokir jika role bukan `cashier` (atau `owner`) atau `custom_permissions` menonaktifkan semua akses kasir.
- Header APK selalu menampilkan: **Nama Outlet**, **Status Shift (`SHIFT BUKA` / `SHIFT TUTUP`)**, **Nama Kasir**, dan **Status Printer Bluetooth**.

### 5.2 Mekanisme Kas Awal, Guard Buka/Tutup Shift (`is_shift_open`) & Closing Shift (Sama Seperti Web)
1. **Saat Shift Masih Tutup (`outlets.is_shift_open = false`):**
   - Setelah login, APK menampilkan banner peringatan *"Shift Kasir Ditutup — Input Kas Awal untuk membuka & menerima pesanan"* (dan memblokir transaksi baru serta Open Bill sampai shift dibuka).
2. **Input Kas Awal & Buka Shift (`saveShiftDraftAction` dengan `markShiftOpen: true`):**
   - Kasir membuka **Closing Shift → Kas Awal, Kas Akhir & Penutup**, mengisi **Modal Kas Awal (Rp)**, **Kasir Shift In (Masuk)**, dan jam **Mulai Shift (WIB)**, lalu menekan **Simpan Kas Awal & Buka Shift**.
   - Server menyimpan draft ke `cashier_shift_drafts` dan mengaktifkan `outlets.is_shift_open = true`, sehingga POS Kasir, Open Bill, dan Order QR Meja langsung terbuka.
3. **Selama Shift Berjalan:**
   - Kasir bisa mengganti **Kasir Shift In / Out**, memilih **Rentang Waktu Shift (Preset: Hari Ini 00:00–Skrg | Shift Pagi 07:00–15:00 | Shift Sore 15:00–Skrg)**, lalu menekan **Muat Ulang Transaksi** untuk menghitung real-time omzet tunai, QRIS, Split Payment, pembukuan kas masuk/keluar, & refund tunai.
4. **Akhiri & Tutup Shift (`saveShiftClosingReportAction`):**
   - Kasir menghitung fisik uang laci → mengisi **Kas Akhir Aktual** & **Catatan Penutup** → menekan **Tutup Shift Final**.
   - Server menyimpan laporan permanen ke `audit_logs` (`entity = 'cashier_shifts'`, `action = 'shift.closed'`), memposting biaya kas shift ke `accounting_journals`, mereset `cashier_shift_drafts`, **menonaktifkan penerimaan pesanan (`outlets.is_shift_open = false`)**, dan mencetak struk Closing Shift via Bluetooth ESC/POS.

### 5.3 Kasir & Pesanan Aktif
- **Auto-Refresh / Realtime Polling:** Daftar order `PENDING` otomatis terbarui saat pelanggan meja mengirim order atau menekan **Saya Sudah Bayar**.
- **Verifikasi QRIS Meja:** Menampilkan **Nomor Meja (`MEJA-<no>`)**, **Nominal Tagihan**, **Status Klaim Pelanggan**, dan **Sisa Waktu Kedaluwarsa**. Kasir mencocokkan mutasi masuk lalu menekan **Pembayaran Sesuai**.
- **Pembayaran Tunai & Split Payment:**
  - Tunai: Input nominal uang diterima, server & app menghitung kembalian.
  - Split Payment: Memecah pembayaran dalam 1 bill (kombinasi **Tunai + QRIS** yang jumlahnya tepat sama dengan total tagihan).
  - Entertain: Khusus otorisasi yang sesuai, mencatat `is_entertain = true` dan `entertain_reason` wajib (mengecualikan nilai kas dari omzet & kas laci).
- **Revisi Order & Diskon (Hanya `PENDING`):** Kasir dapat menambah/mengubah item/qty sebelum bayar atau memberi diskon dengan validasi batas maksimum kasir (`max_cashier_discount_percent` / `max_cashier_discount_amount`).
- **Pembatalan / Void (Full & Per Item):**
  - Order `PENDING` dapat dibatalkan dengan alasan wajib.
  - Order `PAID`/`READY`/`SERVED` **tidak bisa diedit itemnya**; koreksi hanya melalui fitur **Batalkan Order / Batal Per Item (Void)** dengan alasan wajib (membuat `refunds`, `order_void_records`, mengembalikan stok bahan baku, dan memposting jurnal pembalik `JV-RFD`).

### 5.4 POS / Order Manual, Open Bill & Tambah Pesanan Open Bill
- Menampilkan kategori aktif & menu aktif outlet (`products` + `product_addon_groups` + `product_addon_options`).
- **Open Bill Lengkap (Buat Baru + Tambah Pesanan):**
  - Kasir dapat menyimpan keranjang sebagai **Open Bill** (`createOpenBillOrderAction`, berstatus `PENDING` + `is_open_bill = true`, tidak ikut kedaluwarsa otomatis 15 menit).
  - Untuk Open Bill yang sudah aktif di tab **Pesanan**, kasir dapat menekan **Tambah Pesanan** untuk membuka POS dalam mode Open Bill tersebut dan menambahkan menu tambahan (`appendItemsToOpenBillAction`) sebelum akhirnya dibayar lunas.
- Menu yang terhubung ke master bahan baku (`linked_ingredient_id`) menampilkan sisa stok nyata (`stock_qty`); jika stok `0` / `is_available = false`, menu tidak bisa dipesan.
- Harga yang tampil di POS mengikuti harga jual master outlet (jika `linked_ingredient` memiliki `selling_price > 0`, harga tersinkron otomatis).
- Untuk pesanan **Takeaway**, kasir dapat mengisi **Biaya Pelayanan Takeaway (Rp)** yang masuk ke perhitungan **sebelum pajak** sesuai aturan `money.ts`.
- Idempotency key wajib dikirim pada setiap submit order agar jaringan lambat tidak membuat transaksi ganda.

### 5.5 Closing Shift & Pembukuan Shift
- **Kas Awal, Kas Akhir & Penutup:**
  - Menarik draft shift dari `cashier_shift_drafts`.
  - Menghitung otomatis penjualan tunai shift, penjualan QRIS shift, split payment (pecahan tunai masuk ke ekspektasi kas laci, pecahan QRIS masuk rekap QRIS), pembukuan kas masuk/keluar, refund tunai, dan selisih kas (`Kas Akhir Aktual - Ekspektasi Kas Laci`).
  - Simpan final menulis snapshot laporan ke `audit_logs` (`entity = 'cashier_shifts'`, `action = 'shift.closed'`), mengunci pesanan shift (`outlets.is_shift_open = false`), dan mencetak struk Closing Shift.
- **Pembukuan Uang Masuk & Keluar:** Memisahkan transaksi **Kas Laci** (memengaruhi ekspektasi kas laci) vs **Transfer Bank / Non-Laci**, lalu memposting ke `accounting_journals` (tanggal WIB) sehingga langsung masuk ke **Laporan Keuangan & Dashboard Owner**.

---

## 6. Pemetaan Lengkap Database Supabase untuk APK Kasir

Berikut seluruh tabel PostgreSQL (`public.*`) dan sumber auth yang dibaca/ditulis oleh APK Kasir beserta fungsi pastinya:

### 6.1 Tabel Autentikasi, Profil & Konfigurasi Outlet
| Tabel Database | Operasi (APK Kasir) | Kolom Kunci yang Dipakai | Kegunaan di APK Kasir |
| --- | --- | --- | --- |
| `auth.users` | Read (via Supabase Auth) | `id`, `email`, `encrypted_password` | Verifikasi email/password login & refresh JWT Bearer token |
| `public.profiles` | Read | `id`, `outlet_id`, `full_name`, `role`, `is_active`, `deleted_at`, `custom_permissions` | Cek role `cashier`, validasi cabang tugas, serta izin per modul (`dashboard = false`) |
| `public.outlets` | Read & Update (`is_shift_open`, `shift_*`) | `id`, `name`, `address`, `phone`, `receipt_footer`, `wifi_name`, `wifi_password`, `order_expiry_minutes`, `tax_enabled`, `tax_percent`, `service_enabled`, `service_percent`, `price_includes_tax`, `max_cashier_discount_percent`, `max_cashier_discount_amount`, `qris_enabled`, `qris_merchant_name`, `qris_raw_payload`, `is_shift_open`, `shift_opened_*`, `shift_closed_*` | Identitas struk & WiFi pelanggan, aturan pajak/servis & batas diskon kasir, payload QRIS toko, serta buka/tutup penerimaan order shift |
| `public.tables` | Read | `id`, `outlet_id`, `table_no`, `name`, `qr_token`, `is_active` | Daftar pilihan meja pada POS / Order Manual & label meja pada kartu pesanan & struk |
| `public.printer_stations` | Read, Insert, Update, Archive/Restore *(via Web/Mobile Setting Printer)* | `id`, `outlet_id`, `station_name`, `station_role` (`cashier`/`bar`/`kitchen`/`checker`), `print_template`, `paper_size`, `bt_device_id`, `bt_device_name`, `is_active` | Kelola station printer thermal, pairing perangkat Bluetooth Classic per station, template cetak, & ukuran kertas `58mm`/`80mm` |

### 6.2 Tabel Katalog Menu, Add-on & Stok Outlet
| Tabel Database | Operasi (APK Kasir) | Kolom Kunci yang Dipakai | Kegunaan di APK Kasir |
| --- | --- | --- | --- |
| `public.categories` | Read | `id`, `outlet_id`, `name`, `sort_order`, `is_active`, `deleted_at` | Tab/filter kategori menu di layar POS & Menu Kedai |
| `public.products` | Read & Update (`is_available`, `stock_qty`) | `id`, `outlet_id`, `category_id`, `name`, `price`, `cogs_estimate`, `stock_qty`, `linked_ingredient_id`, `image_url`, `is_available`, `is_active`, `deleted_at` | Daftar menu jual POS, foto menu, status habis/tersedia, harga snapshot order, serta sisa stok jual |
| `public.product_addon_groups` | Read | `id`, `outlet_id`, `name`, `selection_mode`, `is_required`, `sort_order`, `is_active` | Grup pilihan add-on menu (misal *Pilihan Suhu* atau *Topping*) |
| `public.product_addon_options` | Read | `id`, `group_id`, `name`, `additional_price`, `is_active`, `sort_order` | Pilihan opsi add-on (mis. *Ice*, *Hot*, +harga) di keranjang POS |
| `public.product_addon_assignments` | Read | `outlet_id`, `product_id`, `addon_group_id`, `sort_order` | Menentukan grup add-on mana yang muncul pada tiap menu |
| `public.ingredients` | Read & Update (`current_stock`, `storage_stock` via server & opname) | `id`, `outlet_id`, `name`, `category`, `unit`, `current_stock`, `min_stock`, `unit_cost`, `selling_price`, `storage_stock`, `is_active` | Sumber harga jual/stok menu yang terhubung `linked_ingredient_id`, daftar bahan untuk **Stock Opname**, serta pemotongan stok saat order `PAID` |
| `public.product_recipes` | Read (via Server saat `PAID`/Void) | `outlet_id`, `product_id`, `ingredient_id`, `qty_per_portion` | Dipakai server otomatis untuk memotong stok bahan resep & menghitung HPP nyata saat kasir klik **Bayar** |

### 6.3 Tabel Pesanan, Pembayaran, Split Bill & Refund/Void
| Tabel Database | Operasi (APK Kasir) | Kolom Kunci yang Dipakai | Kegunaan di APK Kasir |
| --- | --- | --- | --- |
| `public.orders` | Read, Insert, Update | `id`, `outlet_id`, `order_no`, `table_id`, `customer_name`, `source`, `order_type`, `status`, `is_open_bill`, `is_entertain`, `entertain_reason`, `version`, `subtotal`, `discount`, `discount_reason`, `service_rate`, `service_amount`, `tax_rate`, `tax_amount`, `price_includes_tax`, `total`, `cogs_amount`, `payment_choice`, `expires_at`, `paid_by`, `paid_at`, `cancelled_by`, `cancelled_at`, `cancel_reason`, `created_at` | Inti seluruh antrian `PENDING`, **Open Bill**, order **Lunas (`PAID`/`READY`/`SERVED`)**, **Entertain**, **Expired**, dan **Cancelled** |
| `public.order_items` | Read, Insert, Update, Delete (saat `PENDING`) | `id`, `order_id`, `product_id`, `product_name`, `unit_price`, `qty`, `note`, `addons_snapshot`, `line_total`, `cogs_unit_snapshot`, `cogs_line_total` | Snapshot item, add-on, catatan, dan harga jual/HPP per item dalam setiap struk/pesanan |
| `public.payments` | Read, Insert | `id`, `order_id`, `method` (`cash`/`qris`/`split`), `amount_received`, `change_amount`, `paid_by`, `created_at` | Mencatat pembayaran sah per order (1 pembayaran per order) & nominal kembalian |
| `public.payment_splits` | Read, Insert | `id`, `order_id`, `method` (`cash`/`qris`), `amount`, `amount_received`, `change_amount` | Menyimpan rincian pecahan **Split Payment** dalam 1 transaksi agar tunai laci & QRIS tercatat akurat |
| `public.refunds` | Read, Insert | `id`, `order_id`, `amount`, `reason_category`, `reason`, `refunded_by`, `created_at` | Mencatat pengembalian dana saat pembatalan order lunas atau void per item |
| `public.order_void_records` | Read, Insert | `id`, `outlet_id`, `order_id`, `order_no`, `void_scope`, `product_id`, `product_name`, `qty_before`, `qty_after`, `qty_cancelled`, `unit_price`, `void_amount`, `reason_category`, `reason`, `actor_user_id`, `actor_name`, `created_at` | Riwayat lengkap pembatalan/void item untuk tab **Pembatalan & Void Item** di Kasir & Closing Shift |

### 6.4 Tabel Efek Samping Otomatis Server (Stok, Opname, Shift, Pembukuan & Audit)
| Tabel Database | Operasi dari Aksi Kasir | Kolom Kunci yang Dipakai | Kegunaan & Keterhubungan |
| --- | --- | --- | --- |
| `public.cashier_shift_drafts` | Read, Upsert, Delete | `outlet_id`, `opening_cash`, `shift_in_cashier_name`, `shift_out_cashier_name`, `shift_start_iso`, `incomes_json`, `expenses_json`, `updated_by` | Menyimpan modal kas awal & catatan sementara kas masuk/keluar sebelum tombol final tutup shift |
| `public.shift_expense_categories` | Read *(opsional fallback bawaan jika migrasi `000020` belum dijalankan)* | `outlet_id`, `name`, `is_active` | Pilihan kategori pengeluaran kas shift pada form Closing Shift |
| `public.accounting_journals` | Read, Insert, Update/Delete *(khusus entri manual/transfer)* | `id`, `outlet_id`, `journal_no`, `entry_date` (WIB), `description`, `debit_account`, `credit_account`, `amount`, `source_type`, `reference_id`, `created_by`, `created_by_name` | • Otomatis terisi saat order `PAID` (`order_paid`, `order_cogs`), void (`order_refund`), & entertain (`JV-ENT`)<br>• Dibaca/ditulis langsung oleh menu **Pembukuan Uang Masuk & Keluar** di Closing Shift kasir |
| `public.stock_movements` | Insert otomatis server | `outlet_id`, `ingredient_id`, `movement_type`, `qty_delta`, `stock_before`, `stock_after`, `unit_cost`, `total_cost`, `reference_type`, `reference_id`, `notes`, `created_by` | Tercatat otomatis (`sale_deduct` saat lunas, `refund_restore` saat void) untuk **Kartu Stok Outlet** |
| `public.stock_opnames` | Read & Insert (`waiting_approval`) | `id`, `outlet_id`, `opname_no`, `opname_phase`, `warehouse_scope`, `items_json`, `total_variance_amount`, `status`, `submitted_by`, `digital_signature`, `notes`, `created_at` | Menyimpan hasil **Stock Opname Blind Count + TTD Digital** yang diinput kasir untuk diperiksa Owner |
| `public.audit_logs` | Append-only Insert (Trigger DB + Laporan Closing Shift) | `id`, `outlet_id`, `user_id`, `role`, `action`, `entity`, `entity_id`, `before`, `after`, `reason`, `prev_hash`, `hash`, `created_at` | 1) Log audit anti-ubah berantai hash pada setiap login, bayar, diskon, revisi, & void<br>2) Penyimpan resmi laporan final **Closing Shift** (`entity = 'cashier_shifts'`, `action = 'shift.closed'`) yang tampil di **Riwayat Closing Shift** |

### 6.5 Tabel Request Stok & Terima / Tolak Kiriman Stok Outlet
| Tabel Database | Operasi dari Aksi Kasir | Kolom Kunci yang Dipakai | Kegunaan & Keterhubungan |
| --- | --- | --- | --- |
| `public.warehouse_transfers` | Read & Update (`status`, `responded_*`, `rejection_reason`) | `id`, `transfer_no`, `source_type`, `source_label`, `target_type`, `target_outlet_id`, `status` (`pending_receipt` / `received` / `rejected`), `total_value`, `notes`, `responded_by`, `responded_by_name`, `responded_at`, `rejection_reason`, `created_at` | Daftar kiriman barang masuk dari Gudang Umum ke outlet; kasir klik **Terima** atau **Tolak (+ Alasan)** |
| `public.warehouse_transfer_items` | Read | `transfer_id`, `central_ingredient_id`, `target_outlet_ingredient_id`, `item_name_snapshot`, `qty`, `unit_cost`, `subtotal` | Rincian daftar barang, qty, dan nilai kiriman dalam dokumen mutasi |
| `public.outlet_stock_requests` | Read & Insert | `id`, `request_no`, `outlet_id`, `outlet_name_snapshot`, `status` (`pending` / `approved` / `rejected` / `fulfilled`), `notes`, `requested_by`, `requested_by_name`, `created_at` | Header permintaan stok dari outlet kasir ke Gudang Umum pusat + filter riwayat tanggal |
| `public.outlet_stock_request_items` | Read & Insert | `request_id`, `central_ingredient_id`, `outlet_ingredient_id`, `item_name_snapshot`, `unit`, `requested_qty` | Detail item & Qty barang yang di-request kasir ke Gudang Umum |
| `public.central_ingredients` | Read *(info ketersediaan pusat & sinkron harga saat Terima Mutasi)* | `id`, `name`, `current_stock`, `selling_price`, `purchase_price`, `purchase_discount`, `shipping_cost`, `ppn_amount`, `max_stock`, `loss_tolerance_percent` | Acuan item Gudang Umum & sumber sinkronisasi harga/toleransi ke `ingredients` & `products` saat kasir klik **Terima** |
| `public.central_outlet_item_mappings` | Read | `central_ingredient_id`, `outlet_id`, `outlet_ingredient_id` | Pemetaan barang pusat ↔ barang outlet untuk Request & Terima Mutasi |
| `public.inventory_categories` | Read | `id`, `outlet_id`, `name`, `sort_order` | Filter kategori bahan saat melihat daftar stok minimal & Request Stok |

---

## 7. Pemetaan Endpoint API `/api/mobile/*` (Untuk APK Android)

### 7.1 Endpoint yang Sudah Tersedia di Repo (`src/app/api/mobile/*`)
| Endpoint | Method | Fungsi | Tabel Utama yang Diakses |
| --- | --- | --- | --- |
| `/api/mobile/auth/login` | `POST` | Login email/password + rekam audit | `auth.users`, `profiles`, `outlets`, `audit_logs` |
| `/api/mobile/auth/refresh` | `POST` | Perpanjang sesi token JWT | `auth.users`, `profiles` |
| `/api/mobile/auth/me` | `GET` | Profil staf aktif & permission modul APK | `profiles`, `outlets` |
| `/api/mobile/pos/catalog` | `GET` | Katalog kategori, menu, stok, add-on, meja, & open bill | `categories`, `products`, `product_addon_*`, `tables`, `outlets` |
| `/api/mobile/pos/orders` | `GET`, `POST` | Ambil antrian `pending`/riwayat & buat order manual / Open Bill | `orders`, `order_items`, `payments`, `refunds`, `tables`, `audit_logs` |
| `/api/mobile/pos/orders/[orderId]/pay` | `POST` | Bayar & verifikasi order `pending` + kembalikan detail struk | `orders`, `order_items`, `payments`, `ingredients`, `product_recipes`, `stock_movements`, `accounting_journals` |
| `/api/mobile/pos/orders/[orderId]/receipt` | `GET` | Ambil detail lengkap struk + WiFi outlet | `orders`, `order_items`, `payments`, `refunds`, `tables`, `outlets` |
| `/api/mobile/shift/handover` | `GET`, `PUT` | Ambil/simpan draft Modal Kas Awal & Operan Shift | `cashier_shift_drafts`, `profiles` |
| `/api/mobile/shift/closing` | `GET`, `POST` | Preview kalkulasi shift & simpan final Closing Shift | `orders`, `payments`, `payment_splits`, `refunds`, `cashier_shift_drafts`, `shift_expense_categories`, `audit_logs`, `outlets`, `printer_stations` |
| `/api/mobile/inventory/opname` | `GET`, `POST` | Ambil bahan outlet & kirim Stock Opname Blind Count | `ingredients`, `stock_opnames` |

### 7.2 Penyesuaian Wajib & Gap Endpoint Baru agar Sesuai PRD Ini (Khusus Kasir Tanpa Dashboard)
Saat ini kode `mobile/` dan `/api/mobile/*` masih memiliki sisa fitur non-kasir & belum memuat beberapa pembaruan web terbaru. Penyesuaian yang harus dikerjakan sebelum rilis APK Kasir:

1. **Hapus Dashboard + Buka Akses Request & Terima Stok untuk Kasir:**
   - Ubah [mobile-permissions.ts](src/lib/mobile-permissions.ts) agar `canDashboardSummary = false` untuk role `cashier`, serta aktifkan `canStockRequest` (`inventory_request`) dan `canTransferConfirm` (`inventory_transfer`) di APK & `ROLE_DEFAULT_PERMISSIONS.cashier` bila disetujui aktif default untuk kasir.
   - Di aplikasi Android [AppNavGraph.kt](mobile/composeApp/src/commonMain/kotlin/kmpl/fnb1621/pos/presentation/navigation/AppNavGraph.kt) & [DashboardScreen.kt](mobile/composeApp/src/commonMain/kotlin/kmpl/fnb1621/pos/presentation/dashboard/DashboardScreen.kt), ganti halaman landing `DASHBOARD` menjadi **Layar Utama Kasir (Pesanan & POS)** tanpa kartu metrik/grafik dashboard, serta sembunyikan menu **Barang Rusak (Waste)** dan **Opname Approval** dari role `cashier`.
2. **Dukung Open Bill Lanjutan, Split Payment & Takeaway Service Charge di `/api/mobile/pos/*`:**
   - Perbarui `POST /api/mobile/pos/orders` & `POST /api/mobile/pos/orders/[orderId]/pay` agar menerima `paymentMethod: "split"`, `splitCashAmount`, `splitQrisAmount` (menulis ke `payment_splits`) dan `takeawayServiceAmount` (nominal Rp sebelum pajak).
   - Tambahkan `POST /api/mobile/pos/orders/[orderId]/append` untuk fitur **Tambah Pesanan ke Open Bill** (`appendItemsToOpenBillAction`).
3. **Samakan Penuh Kas Awal & Mekanisme Closing Shift dengan Web (`/api/mobile/shift/*`):**
   - Perbarui `PUT /api/mobile/shift/handover` agar mendukung flag `markShiftOpen: true` saat kasir simpan **Kas Awal & Buka Shift** (`outlets.is_shift_open = true`) sehingga sama persis dengan web (`saveShiftDraftAction`).
   - Tambahkan opsi **Preset Rentang Shift** (*Hari Ini*, *Shift Pagi*, *Shift Sore*), tampilan **Riwayat Closing Shift**, serta `GET/POST /api/mobile/shift/bookkeeping` (**Pembukuan Uang Masuk & Keluar** ke `accounting_journals`).
4. **Tambahkan Endpoint Request Stok & Terima/Tolak Kiriman Stok (`/api/mobile/inventory/*`):**
   - `GET/POST /api/mobile/inventory/requests` → Ambil stok outlet di bawah minimal stok + riwayat request dengan parameter filter tanggal (`startDate`, `endDate`, `page`, `pageSize`), serta kirim request Qty baru ke Gudang Umum (`outlet_stock_requests`).
   - `GET /api/mobile/inventory/transfers` & `POST /api/mobile/inventory/transfers/[transferId]/confirm` → Ambil daftar kiriman masuk (`pending_receipt`) + riwayat mutasi ber-filter tanggal (`startDate`, `endDate`, `page`, `pageSize`), dan eksekusi **Terima** atau **Tolak (+ alasan wajib)** via `confirmWarehouseTransferAction`.
5. **Lengkapi Setting Printer Bluetooth Tersinkron Database (`/api/mobile/printers`):**
   - Tambahkan endpoint `GET/POST/PATCH /api/mobile/printers` yang membaca/menyimpan ke tabel `printer_stations` (bukan hanya state lokal HP) agar menu **Setting Printer** tersedia penuh di APK Kasir maupun Sidebar Web Kasir (`staff-sidebar-shell.tsx`).
6. **Tambahkan Endpoint Operasi Kasir & Menu Lanjutan + Standar Filter Tanggal:**
   - `PATCH /api/mobile/pos/orders/[orderId]/items` → Revisi item/qty/diskon order `PENDING` (`reviseOrderItemsAction` & `applyOrderDiscountAction`).
   - `POST /api/mobile/pos/orders/[orderId]/void` → Pembatalan penuh atau void per item (`cancelPendingOrderAction`, `cancelAndRefundPaidOrderAction`, `partialVoidOrderItemsAction`).
   - `GET/PATCH /api/mobile/menu` → Daftar Menu & toggle cepat status *Tersedia / Habis* (`products.is_available`).
   - Pastikan seluruh endpoint riwayat (`pos/orders`, `shift/closing`, `shift/bookkeeping`, `inventory/requests`, `inventory/transfers`) mendukung `startDate`, `endDate` (WIB), `page`, & `pageSize` serta mengembalikan pesan `ok` + `message` deskriptif untuk pop-up Berhasil / Gagal di APK.

---

## 8. Aturan Bisnis & Keamanan yang Tidak Boleh Dilanggar

1. **Server-Side Authority:** Total tagihan, diskon, pajak, service charge, HPP (`cogs_amount`), dan kembalian selalu dihitung ulang di server dari harga database, bukan dipercaya dari aplikasi Android.
2. **Concurrency Lock (`version`):** Pembayaran order `PENDING` wajib mengirim `expectedVersion` agar 2 perangkat (misal 1 APK + 1 kasir web) tidak bisa membayar order yang sama bersamaan.
3. **Tanpa Direct DB Access dari APK:** APK Android **tidak pernah** menyimpan `service_role` key dan **tidak pernah** memanggil Supabase REST/Postgres secara langsung — semua komunikasi wajib melalui API `/api/mobile/*` dengan Bearer JWT token dan audit trail otomatis.
4. **Area Sentuh Ramah Jari (Touch-Friendly):** Tombol utama POS, pilih varian Add-on, tombol **Bayar**, dan **Pembayaran Sesuai** di APK Android wajib memiliki area tap minimal `48dp` serta tata letak responsif untuk HP (`>= 360dp`) maupun Tablet (`>= 720dp`).
5. **Di Luar Cakupan APK Kasir Fase 1:** Laporan Keuangan 5 Tab (Laba Rugi, Neraca, Arus Kas, Pajak), Gudang Umum (Pusat), Purchase Order & Supplier, Waste Tracking, Manajemen Staf/Audit Log, Pengaturan Pajak/QRIS/Meja, KDS Dapur, Layar Antar, serta mode offline penuh (transaksi tanpa internet).
