export type FaqCategoryKey =
  | "semua"
  | "pemesanan"
  | "pembayaran"
  | "status"
  | "revisi_struk";

export interface FaqCategoryMeta {
  key: FaqCategoryKey;
  label: string;
}

export interface FaqItem {
  id: string;
  category: Exclude<FaqCategoryKey, "semua">;
  question: string;
  answer: string;
}

export interface RefundStatusRule {
  statusBadge: string;
  title: string;
  eligibility: "Bisa Direvisi / Batal" | "Refund Resmi Kasir/Owner" | "Hanya Owner & Kesalahan Outlet" | "Kedaluwarsa Otomatis";
  tone: "sky" | "amber" | "rose" | "slate";
  actor: string;
  summary: string;
  details: ReadonlyArray<string>;
}

export interface TermsSection {
  id: string;
  number: string;
  title: string;
  points: ReadonlyArray<string>;
}

export const FAQ_CATEGORIES: ReadonlyArray<FaqCategoryMeta> = [
  { key: "semua", label: "Semua Topik" },
  { key: "pemesanan", label: "Pemesanan QR Meja" },
  { key: "pembayaran", label: "Pembayaran QRIS & Tunai" },
  { key: "status", label: "Status & Kedaluwarsa" },
  { key: "revisi_struk", label: "Pajak, Revisi & Struk" },
];

export const GROUP_FAQ_ITEMS: ReadonlyArray<FaqItem> = [
  {
    id: "faq-no-login",
    category: "pemesanan",
    question: "Apakah pelanggan harus membuat akun atau mengunduh aplikasi untuk memesan?",
    answer:
      "Tidak. Pelanggan cukup memindai kode QR yang tersedia di meja masing-masing menggunakan kamera HP atau browser. Menu cabang akan langsung terbuka tanpa login dan tanpa install aplikasi tambahan.",
  },
  {
    id: "faq-table-lock",
    category: "pemesanan",
    question: "Mengapa nomor meja tidak bisa diubah di halaman pemesanan?",
    answer:
      "Nomor meja ditentukan otomatis oleh server berdasarkan token QR unik pada meja Anda demi memastikan pesanan dan pengantaran tiba di meja yang tepat. Jika Anda berpindah meja sebelum memesan, silakan pindai kode QR di meja yang baru.",
  },
  {
    id: "faq-manual-order",
    category: "pemesanan",
    question: "Bagaimana jika saya ingin memesan takeaway atau sedang tidak membawa HP?",
    answer:
      "Anda tetap dapat memesan langsung melalui petugas kasir di cabang (Layar Order Manual). Kasir akan membantu mencatat pesanan dine-in maupun takeaway beserta catatan menu dan pembayaran di kasir.",
  },
  {
    id: "faq-qris-flow",
    category: "pembayaran",
    question: "Bagaimana cara pembayaran menggunakan QRIS di Meja?",
    answer:
      "Setelah menekan Kirim Pesanan dengan metode QRIS di Meja, layar akan menampilkan kode QRIS resmi toko dengan nominal pas sesuai tagihan dan referensi MEJA-<no>. Lakukan pembayaran melalui aplikasi m-banking atau e-wallet Anda, lalu tekan tombol 'Saya Sudah Bayar' (tidak perlu mengunggah tangkapan layar). Kasir akan mencocokkan mutasi masuk dan memverifikasi pesanan Anda.",
  },
  {
    id: "faq-cash-flow",
    category: "pembayaran",
    question: "Bagaimana cara pembayaran Tunai di Kasir?",
    answer:
      "Pilih metode Bayar Tunai di Kasir saat mengirim pesanan dari meja. Tunjukkan nomor meja atau nomor order kepada kasir dan lakukan pembayaran tunai sebelum batas waktu 15 menit berakhir.",
  },
  {
    id: "faq-expiry",
    category: "status",
    question: "Berapa lama batas waktu pembayaran sebelum pesanan kedaluwarsa?",
    answer:
      "Order berstatus PENDING memiliki batas waktu standar 15 menit (atau sesuai pengaturan cabang terkait). Jika pembayaran belum diselesaikan/diverifikasi hingga batas waktu habis, sistem server akan otomatis menandai pesanan sebagai EXPIRED dan Anda dapat membuat pesanan baru.",
  },
  {
    id: "faq-kitchen-trigger",
    category: "status",
    question: "Kapan pesanan saya mulai diproses oleh dapur?",
    answer:
      "Pesanan hanya diteruskan ke Layar Dapur (Kitchen Display System) setelah pembayaran diverifikasi kasir dan status order berubah menjadi PAID. Setelah selesai dimasak, status berubah menjadi READY (Siap Diantar) lalu SERVED saat diantar pelayan ke meja Anda.",
  },
  {
    id: "faq-tracking-expired",
    category: "status",
    question: "Mengapa halaman pantauan status pesanan berakhir setelah makanan diantar?",
    answer:
      "Begitu pelayan menandai pesanan telah diantar (SERVED), atau apabila pesanan berstatus EXPIRED maupun CANCELLED, sesi pemantauan order pada layar HP pelanggan otomatis berakhir demi menjaga privasi dan kebersihan sesi meja bagi pengunjung berikutnya.",
  },
  {
    id: "faq-edit-order",
    category: "revisi_struk",
    question: "Apakah pesanan yang sudah terkirim bisa diubah item atau jumlahnya?",
    answer:
      "Pelanggan tidak dapat mengedit sendiri order yang sudah terkirim. Selama pesanan masih berstatus PENDING (belum dibayar), silakan hubungi kasir di cabang untuk membantu merevisi item atau catatan. Pesanan yang sudah berstatus PAID tidak dapat diedit dan hanya bisa diproses lewat mekanisme pembatalan/refund resmi.",
  },
  {
    id: "faq-tax-service",
    category: "revisi_struk",
    question: "Apakah harga menu sudah termasuk pajak atau service charge?",
    answer:
      "Penerapan pajak dan service charge mengikuti pengaturan resmi masing-masing cabang. Apabila diaktifkan oleh Owner cabang, rincian persentase dan nominalnya ditampilkan transparan di halaman ringkasan pesanan serta pada struk transaksi.",
  },
  {
    id: "faq-receipt",
    category: "revisi_struk",
    question: "Apakah saya bisa meminta cetak atau salinan ulang struk transaksi?",
    answer:
      "Ya. Setelah pembayaran diverifikasi kasir, struk transaksi tersedia dan dapat dicetak oleh kasir (termasuk cetak ulang dari riwayat transaksi di cabang terkait apabila dibutuhkan).",
  },
];

export const REFUND_STATUS_RULES: ReadonlyArray<RefundStatusRule> = [
  {
    statusBadge: "PENDING",
    title: "Pesanan Belum Dibayar / Belum Diverifikasi",
    eligibility: "Bisa Direvisi / Batal",
    tone: "sky",
    actor: "Kasir atau Otomatis Sistem Server",
    summary:
      "Pesanan belum masuk antrean dapur dan belum ada pembayaran yang terverifikasi sebagai lunas.",
    details: [
      "Pelanggan dapat meminta Kasir merevisi item atau membatalkan order sebelum pembayaran dilakukan.",
      "Pelanggan juga dapat membuat pesanan ulang secara langsung jika terdapat kekeliruan pilih menu sebelum membayar.",
      "Jika melewati batas waktu pembayaran (default 15 menit), server otomatis menutup order menjadi EXPIRED tanpa penagihan.",
    ],
  },
  {
    statusBadge: "PAID / READY",
    title: "Sudah Dibayar, Sedang Dimasak atau Siap Diantar",
    eligibility: "Refund Resmi Kasir/Owner",
    tone: "amber",
    actor: "Kasir atau Owner (Dengan Alasan Wajib)",
    summary:
      "Pesanan yang sudah berstatus PAID tidak dapat diedit itemnya, sehingga koreksi atau pembatalan dilakukan melalui pencatatan refund resmi.",
    details: [
      "Kasir atau Owner dapat memproses pembatalan order berstatus PAID atau READY dengan mengisi alasan wajib.",
      "Setiap pembatalan order yang sudah dibayar otomatis membuat catatan refund resmi pada laporan transaksi dan Jejak Audit sistem.",
      "Jika pembatalan disebabkan oleh kendala/kesalahan outlet, stok bahan baku sesuai resep (BOM) dikembalikan sesuai prosedur sistem.",
    ],
  },
  {
    statusBadge: "SERVED",
    title: "Pesanan Sudah Diantar ke Meja Pelanggan",
    eligibility: "Hanya Owner & Kesalahan Outlet",
    tone: "rose",
    actor: "Khusus Owner Outlet",
    summary:
      "Setelah pesanan selesai disajikan di meja, pembatalan dan refund dibatasi ketat untuk menjaga keadilan operasional.",
    details: [
      "Order berstatus SERVED hanya dapat dibatalkan oleh Owner cabang/grup, tidak bisa diproses sepihak oleh staf lain.",
      "Refund hanya disetujui apabila kesalahan berasal dari pihak outlet (contoh: salah menu yang disajikan, item kurang/rusak, atau masalah kualitas makanan/minuman).",
      "Kesalahan pemilihan dari pihak pelanggan (salah memilih menu/varian atau berubah pikiran setelah hidangan disajikan) tidak memenuhi syarat pembatalan maupun refund.",
    ],
  },
  {
    statusBadge: "EXPIRED",
    title: "Kedaluwarsa Melewati Batas Waktu 15 Menit",
    eligibility: "Kedaluwarsa Otomatis",
    tone: "slate",
    actor: "Job Otomatis Server POS",
    summary:
      "Order PENDING yang melewati batas waktu tidak diteruskan ke dapur dan tidak ditagihkan.",
    details: [
      "Jika Anda belum melakukan transfer/pembayaran, silakan langsung buat pesanan baru dari QR meja.",
      "Apabila Anda terlanjur melakukan transfer QRIS tepat saat batas waktu berakhir, segera tunjukkan bukti mutasi dan nomor meja/order kepada Kasir untuk pengecekan dan tindak lanjut di cabang.",
    ],
  },
];

export const REFUND_PROCEDURE_STEPS: ReadonlyArray<{
  step: string;
  title: string;
  description: string;
}> = [
  {
    step: "01",
    title: "Siapkan Nomor Order / Struk & Nomor Meja",
    description:
      "Simpan atau catat nomor order (contoh format YYYYMMDD-0001), nomor meja tempat Anda duduk, serta bukti mutasi bila membayar via QRIS.",
  },
  {
    step: "02",
    title: "Sampaikan Langsung ke Kasir atau Penanggung Jawab Cabang",
    description:
      "Informasikan kendala pesanan di lokasi cabang agar Kasir atau Owner dapat segera memeriksa status order pada sistem POS secara real-time.",
  },
  {
    step: "03",
    title: "Verifikasi Alasan & Pencatatan Refund Resmi",
    description:
      "Jika memenuhi ketentuan, Kasir atau Owner memproses pembatalan dengan kategori alasan resmi yang tercatat permanen pada laporan transaksi dan audit trail.",
  },
];

export const TERMS_SECTIONS: ReadonlyArray<TermsSection> = [
  {
    id: "pasal-1",
    number: "01",
    title: "Ruang Lingkup Layanan 1621F&B Group",
    points: [
      "Syarat dan Ketentuan ini berlaku bagi seluruh pengunjung dan pelanggan yang menggunakan layanan situs profil maupun sistem pemesanan digital (self-order QR meja dan kasir POS) di cabang naungan 1621F&B Group (LATTESPACE, KAITEKI RAMEN, SAIKO RAMEN, dan cabang aktif lainnya).",
      "Dengan memindai kode QR meja dan mengirimkan pesanan, pelanggan dianggap telah membaca, memahami, dan menyetujui ketentuan operasional yang berlaku pada cabang terkait.",
    ],
  },
  {
    id: "pasal-2",
    number: "02",
    title: "Pemesanan Mandiri via QR Meja (/m/[token])",
    points: [
      "Setiap meja di cabang dilengkapi kode QR unik dengan token acak. Nomor meja ditentukan sepenuhnya oleh server berdasarkan kode QR yang dipindai dan tidak dapat diubah oleh pelanggan.",
      "Pelanggan tidak memerlukan akun pribadi untuk memesan; halaman pemesanan hanya menampilkan katalog dan status order untuk meja terkait.",
      "Demi kelancaran operasional dapur dan mencegah penyalahgunaan, sistem POS memberlakukan batas wajar jumlah jenis item serta jumlah order aktif (PENDING) per meja dalam satu waktu.",
    ],
  },
  {
    id: "pasal-3",
    number: "03",
    title: "Harga, Pajak, Service Charge, dan Ketersediaan Menu",
    points: [
      "Seluruh nominal transaksi menggunakan mata uang Rupiah bulat (integer) dan total tagihan dihitung secara resmi oleh server POS.",
      "Nama produk dan harga disalin sebagai snapshot pada saat pesanan dibuat, sehingga perubahan harga di kemudian hari tidak mengubah rincian transaksi yang sudah terbentuk.",
      "Penerapan pajak dan service charge mengikuti konfigurasi resmi yang diaktifkan oleh Owner cabang masing-masing dan ditampilkan transparan sebelum Anda menyelesaikan pembayaran.",
      "Menu yang berstatus habis tidak dapat ditambahkan ke keranjang pemesanan.",
    ],
  },
  {
    id: "pasal-4",
    number: "04",
    title: "Pembayaran QRIS di Meja & Tunai di Kasir",
    points: [
      "Untuk pembayaran QRIS di meja, pelanggan wajib mentransfer sesuai nominal murni tagihan pada QRIS toko yang tampil dan menekan tombol konfirmasi 'Saya Sudah Bayar' setelah pembayaran berhasil.",
      "Pesanan hanya diteruskan ke dapur setelah kasir memverifikasi pembayaran masuk dan mengubah status order menjadi PAID. Satu order hanya dapat memiliki satu pembayaran sah.",
      "Order berstatus PENDING yang tidak dibayar atau diverifikasi melewati batas waktu cabang (default 15 menit WIB) akan kedaluwarsa otomatis (EXPIRED) oleh sistem server.",
    ],
  },
  {
    id: "pasal-5",
    number: "05",
    title: "Revisi, Pembatalan, Refund, & Masa Aktif Sesi Pemantauan",
    points: [
      "Pelanggan tidak dapat mengedit pesanan yang sudah terkirim. Perubahan item sebelum bayar (PENDING) hanya dapat dilakukan melalui Kasir, sedangkan order berstatus PAID mengikuti Ketentuan Refund resmi cabang.",
      "Begitu pesanan berstatus SERVED (sudah diantar), EXPIRED, atau CANCELLED, sesi pemantauan status order pada browser pelanggan otomatis berakhir dan tidak dapat diakses kembali.",
    ],
  },
  {
    id: "pasal-6",
    number: "06",
    title: "Keamanan Data, Privasi, & Pencatatan Jejak Audit",
    points: [
      "1621F&B Group menjaga kerahasiaan data transaksi setiap pelanggan dengan pembatasan akses berbasis server sehingga pelanggan tidak dapat melihat pesanan meja lain.",
      "Setiap aksi penting seperti pembuatan order, verifikasi pembayaran, revisi, pembatalan, dan refund dicatat otomatis pada sistem audit internal cabang sesuai zona waktu Asia/Jakarta (WIB) sebagai bukti layanan yang akuntabel.",
    ],
  },
];

export function filterFaqItems(
  items: ReadonlyArray<FaqItem>,
  category: FaqCategoryKey,
  searchQuery: string
): FaqItem[] {
  const cleanQuery = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    const matchesCategory = category === "semua" || item.category === category;
    if (!matchesCategory) return false;
    if (!cleanQuery) return true;
    return (
      item.question.toLowerCase().includes(cleanQuery) ||
      item.answer.toLowerCase().includes(cleanQuery)
    );
  });
}
