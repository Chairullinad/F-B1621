"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Handshake,
  HelpCircle,
  Instagram,
  MapPin,
  MessageCircle,
  MessageSquareHeart,
  Phone,
  QrCode,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import type {
  GroupProfileBranchView,
  GroupProfilePageData,
} from "@/lib/group-profile";
import {
  PublicProfileShell,
  type StaffActionTarget,
} from "./public-profile-shell";

interface GroupProfileViewProps {
  data: GroupProfilePageData;
  staffAction?: StaffActionTarget | null;
}

export function GroupProfileView({
  data,
  staffAction,
}: GroupProfileViewProps) {
  const [selectedBranchId, setSelectedBranchId] = React.useState<string>("ALL");

  const visibleBranches = React.useMemo(() => {
    if (selectedBranchId === "ALL") {
      return data.branches;
    }
    const found = data.branches.filter((b) => b.id === selectedBranchId);
    return found.length > 0 ? found : data.branches;
  }, [data.branches, selectedBranchId]);

  return (
    <PublicProfileShell branches={data.branches} staffAction={staffAction}>
      {/* 1. HERO SECTION — IDENTITAS 1621F&B GROUP */}
      <section
        id="tentang"
        className="relative overflow-hidden bg-gradient-to-b from-[#D2E8FE] via-[#DFEEFE] to-[#EDF5FF] dark:from-[#0b1322] dark:via-[#0f172a] dark:to-[#090d16] border-b border-sky-200/70 dark:border-slate-800"
      >
        {/* Pola dekoratif selaras halaman login POS */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -top-24 -left-24 h-80 w-80 rounded-full bg-sky-300/35 dark:bg-sky-600/15 blur-3xl" />
          <div className="absolute -bottom-28 -right-20 h-96 w-96 rounded-full bg-[#1E88E5]/20 dark:bg-sky-500/10 blur-3xl" />
          <div
            className="absolute inset-0 opacity-30 dark:opacity-15"
            style={{
              backgroundImage:
                "radial-gradient(rgba(30, 136, 229, 0.18) 1px, transparent 1px)",
              backgroundSize: "24px 24px",
            }}
          />
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-14 lg:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            {/* Kolom Kiri: Narasi & CTA */}
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/90 dark:border-sky-800 bg-white/90 dark:bg-slate-900/90 px-3.5 py-1.5 text-xs font-bold text-[#1E88E5] dark:text-sky-300 shadow-2xs">
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span>Profil Resmi Grup &bull; {data.branches.length} Cabang Kuliner</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.15]">
                {data.groupName}
                <span className="mt-1 block text-xl sm:text-2xl lg:text-[26px] font-bold text-[#1E88E5] dark:text-sky-400">
                  {data.tagline}
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {data.summary}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#cabang"
                  className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-gradient-to-r from-[#1E88E5] to-[#0284C7] px-5 py-3 text-sm font-bold text-white shadow-[0_12px_24px_-8px_rgba(30,136,229,0.55)] transition hover:from-[#1976D2] hover:to-[#0369A1] active:scale-[0.99]"
                >
                  <Store className="h-4 w-4" />
                  <span>Jelajahi 3 Cabang Kami</span>
                  <ArrowRight className="h-4 w-4" />
                </a>

                <a
                  href="#layanan"
                  className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-slate-300/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 px-5 py-3 text-sm font-bold text-slate-700 dark:text-slate-200 shadow-2xs transition hover:bg-white dark:hover:bg-slate-800 hover:border-[#1E88E5]/60"
                >
                  <QrCode className="h-4 w-4 text-[#1E88E5]" />
                  <span>Standar Layanan QR Meja</span>
                </a>
              </div>
            </div>

            {/* Kolom Kanan: Kartu Ringkasan Ekosistem & Cabang ala Kios/Holding POS */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl bg-[#2E3E4E] dark:bg-slate-900 border border-slate-700/70 dark:border-slate-800 p-5 sm:p-6 text-white shadow-[0_24px_50px_-16px_rgba(15,23,42,0.38)] space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/logo-1621group-stacked.png"
                        alt="Logo 1621 Group"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold tracking-tight truncate">
                        Portofolio Brand Aktif
                      </p>
                      <p className="text-[11px] text-slate-300 truncate">
                        {data.source === "database"
                          ? "Tersinkron langsung dengan data POS"
                          : "Profil standar cabang 1621F&B Group"}
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-[11px] font-bold text-emerald-300 shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Aktif
                  </span>
                </div>

                <div className="space-y-2.5">
                  {data.branches.map((branch) => (
                    <a
                      key={branch.id}
                      href={`#cabang-${branch.id}`}
                      className="group flex items-center justify-between gap-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 px-3.5 py-2.5 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1 overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={branch.logoUrl}
                            alt={branch.name}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: branch.themeColor }}
                            />
                            <p className="text-sm font-bold text-white truncate group-hover:text-sky-300 transition-colors">
                              {branch.name}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-300 truncate">
                            {branch.categoryLabel} &bull; {branch.operatingHours}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" />
                    </a>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="rounded-xl bg-white/10 px-2 py-2">
                    <p className="text-xs font-extrabold text-white">
                      {data.branches.length} Cabang
                    </p>
                    <p className="text-[10px] text-slate-300">Multi-Brand</p>
                  </div>
                  <div className="rounded-xl bg-white/10 px-2 py-2">
                    <p className="text-xs font-extrabold text-white">
                      QR &amp; Kasir
                    </p>
                    <p className="text-[10px] text-slate-300">QRIS / Tunai</p>
                  </div>
                  <div className="rounded-xl bg-white/10 px-2 py-2">
                    <p className="text-xs font-extrabold text-white">WIB</p>
                    <p className="text-[10px] text-slate-300">Real-Time POS</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. KPI / KEUNGGULAN GRUP */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.highlights.map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {item.label}
              </div>
              <div className="mt-1.5 text-lg font-extrabold text-[#1E88E5] dark:text-sky-400">
                {item.value}
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. SHOWCASE 3 CABANG 1621F&B GROUP */}
      <section
        id="cabang"
        className="mx-auto max-w-6xl px-4 sm:px-6 pb-12 sm:pb-16 space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 dark:border-sky-800 bg-[#EBF5FF] dark:bg-sky-950/60 px-3 py-1 text-xs font-semibold text-[#1E88E5] dark:text-sky-300">
              <UtensilsCrossed className="h-3.5 w-3.5" />
              <span>Jaringan Outlet Resmi</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Cabang di Bawah 1621F&amp;B Group
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Informasi deskripsi, alamat, jam operasional, dan identitas tiap
              cabang dibaca dari konfigurasi cabang aktif pada sistem POS saat
              ini.
            </p>
          </div>

          {/* Filter Cepat Cabang (Touch-Friendly min 44px) */}
          <div
            role="tablist"
            aria-label="Filter Cabang 1621F&B Group"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedBranchId === "ALL"}
              onClick={() => setSelectedBranchId("ALL")}
              className={`inline-flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold transition cursor-pointer ${
                selectedBranchId === "ALL"
                  ? "bg-[#1E88E5] text-white shadow-xs"
                  : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              Semua ({data.branches.length})
            </button>

            {data.branches.map((branch) => {
              const isSelected = selectedBranchId === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedBranchId(branch.id)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition cursor-pointer ${
                    isSelected
                      ? "bg-[#1E88E5] text-white shadow-xs"
                      : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: isSelected ? "#ffffff" : branch.themeColor,
                    }}
                  />
                  <span>{branch.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {visibleBranches.map((branch) => (
            <BranchProfileCard key={branch.id} branch={branch} />
          ))}
        </div>
      </section>

      {/* 4. STANDAR LAYANAN & EKOSISTEM DIGITAL POS */}
      <section
        id="layanan"
        className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 dark:border-sky-800 bg-[#EBF5FF] dark:bg-sky-950/60 px-3 py-1 text-xs font-semibold text-[#1E88E5] dark:text-sky-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Pengalaman Pelanggan Terintegrasi</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                Bagaimana Layanan di Setiap Cabang Bekerja
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                Seluruh cabang 1621F&amp;B Group berjalan di atas platform POS
                f&amp;b1621 yang menghubungkan meja pelanggan, kasir, dapur,
                pelayan, hingga kontrol stok secara real-time.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {data.standards.map((step, index) => (
              <div
                key={step.title}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5 sm:p-6 shadow-2xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/70 text-sm font-extrabold text-[#1E88E5] dark:text-sky-300 border border-sky-200/80 dark:border-sky-800">
                    0{index + 1}
                  </span>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {step.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>

          {/* 4 Kartu Pusat Informasi: FAQ, Ketentuan Refund, Syarat & Ketentuan, Kontak */}
          <div className="space-y-4 pt-2">
            <div>
              <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                Pusat Informasi, Kebijakan, &amp; Layanan Pelanggan
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Pelajari panduan pemesanan, kebijakan refund, syarat layanan,
                atau hubungi cabang kami secara langsung.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Link
                href="/faq"
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5 shadow-2xs transition hover:border-[#1E88E5]/60 hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                    <HelpCircle className="h-5 w-5" />
                  </span>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                    FAQ
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Jawaban cepat seputar scan QR meja, QRIS, batas waktu 15
                    menit, pajak, &amp; struk.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1E88E5] dark:text-sky-400">
                  <span>Buka FAQ</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>

              <Link
                href="/ketentuan-refund"
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5 shadow-2xs transition hover:border-[#1E88E5]/60 hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                    <RefreshCcw className="h-5 w-5" />
                  </span>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                    Ketentuan Refund
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Aturan pembatalan dan refund order PENDING, PAID, READY,
                    hingga SERVED.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1E88E5] dark:text-sky-400">
                  <span>Baca Ketentuan</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>

              <Link
                href="/syarat-ketentuan"
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5 shadow-2xs transition hover:border-[#1E88E5]/60 hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                    <FileText className="h-5 w-5" />
                  </span>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                    Syarat &amp; Ketentuan
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Ketentuan layanan self-order QR meja, snapshot harga, dan
                    keamanan sesi.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1E88E5] dark:text-sky-400">
                  <span>Baca Syarat</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>

              <Link
                href="/kontak"
                className="group flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 p-5 shadow-2xs transition hover:border-[#1E88E5]/60 hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                    <Phone className="h-5 w-5" />
                  </span>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                    Halaman Kontak
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Alamat cabang, WhatsApp, Instagram, Maps, reservasi, &amp;
                    kerjasama.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1E88E5] dark:text-sky-400">
                  <span>Hubungi Kami</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </div>
          </div>

          {/* Banner CTA Bawah */}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1E88E5] to-[#0284C7] p-6 sm:p-8 text-white shadow-[0_20px_45px_-18px_rgba(30,136,229,0.55)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/15"
            />
            <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              <div className="space-y-1.5 max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-wider text-sky-100">
                  Ekosistem Operasional 1621F&amp;B Group
                </p>
                <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  Kelola Operasional Cabang atau Pantau Kinerja Outlet
                </h3>
                <p className="text-xs sm:text-sm text-sky-50/90 leading-relaxed">
                  Pelanggan dapat memesan langsung dengan memindai QR yang
                  tersedia di meja cabang. Untuk staf dan pemilik usaha, silakan
                  masuk melalui portal resmi POS.
                </p>
              </div>

              <a
                href={staffAction?.href ?? "/login"}
                className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-extrabold text-[#1E88E5] shadow-sm transition hover:bg-sky-50 active:scale-[0.99]"
              >
                <span>{staffAction?.label ?? "Masuk ke Portal Staf"}</span>
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </PublicProfileShell>
  );
}

function BranchProfileCard({ branch }: { branch: GroupProfileBranchView }) {
  const hasActionLinks = Boolean(
    branch.whatsappUrl ||
      branch.instagramUrl ||
      branch.mapsUrl ||
      branch.reservationUrl ||
      branch.partnershipUrl ||
      branch.feedbackUrl
  );

  return (
    <article
      id={`cabang-${branch.id}`}
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_6px_20px_-8px_rgba(30,136,229,0.18)] transition hover:shadow-md"
    >
      {/* Garis Identitas Warna Cabang (selaras kartu Holding Dashboard) */}
      <div
        className="h-1.5 w-full"
        style={{ backgroundColor: branch.themeColor }}
      />

      {/* Visual Header Cabang */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={branch.coverImageUrl}
          alt={branch.name}
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />

        <div className="absolute inset-x-3.5 top-3.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-slate-950/70 backdrop-blur-xs px-3 py-1 text-[11px] font-bold text-white border border-white/15">
            {branch.categoryLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 px-2.5 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-100 shadow-xs">
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: branch.isActive ? "#10B981" : "#94A3B8",
              }}
            />
            <span>{branch.isActive ? "Operasional Aktif" : "Tutup"}</span>
          </span>
        </div>
      </div>

      {/* Konten Kartu Cabang */}
      <div className="relative flex flex-1 flex-col p-5 pt-0 space-y-4">
        {/* Logo & Nama Cabang */}
        <div className="-mt-7 flex items-end gap-3.5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white dark:border-slate-800 bg-white p-1.5 shadow-md">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={branch.logoUrl}
              alt={`Logo ${branch.name}`}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 pt-7">
            <h3 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {branch.name}
            </h3>
            {branch.tagline && (
              <p className="text-xs italic text-[#1E88E5] dark:text-sky-400 line-clamp-1">
                &ldquo;{branch.tagline}&rdquo;
              </p>
            )}
          </div>
        </div>

        {/* Deskripsi Cabang dari POS */}
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {branch.description}
        </p>

        {/* Rincian Operasional */}
        <div className="space-y-2 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-3.5 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-2.5">
            <Clock className="h-4 w-4 shrink-0 text-[#1E88E5] mt-0.5" />
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Jam Buka:{" "}
              </span>
              <span>{branch.operatingHours}</span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <MapPin className="h-4 w-4 shrink-0 text-[#1E88E5] mt-0.5" />
            <span className="leading-snug">
              {branch.address ||
                "Alamat lengkap diatur pada profil outlet di POS"}
            </span>
          </div>

          {branch.phone && (
            <div className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-[#1E88E5]" />
              <span>{branch.phone}</span>
            </div>
          )}

          {branch.instagramHandle && (
            <div className="flex items-center gap-2.5">
              <Instagram className="h-4 w-4 shrink-0 text-[#1E88E5]" />
              <span>{branch.instagramHandle}</span>
            </div>
          )}

          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            <span>
              {branch.qrisEnabled
                ? "QRIS di Meja & Tunai di Kasir"
                : "Pembayaran Tunai di Kasir"}{" "}
              &bull; Batas bayar {branch.orderExpiryMinutes} menit
            </span>
          </div>
        </div>

        {/* Badge Pengaturan Layanan Transparan */}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          <span className="inline-flex items-center rounded-full border border-sky-200/80 dark:border-sky-800 bg-[#EBF5FF] dark:bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-[#1976D2] dark:text-sky-300">
            Self-Order QR Meja
          </span>
          <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {branch.taxEnabled || branch.serviceEnabled
              ? "Pajak/Service Sesuai Cabang"
              : "Harga Nett Tanpa Pajak Tambahan"}
          </span>
        </div>

        {/* Tautan Aksi Opsional & Kontak Publik Cabang */}
        {hasActionLinks && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
            {branch.whatsappUrl && (
              <a
                href={branch.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            )}
            {branch.instagramUrl && (
              <a
                href={branch.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 px-3 text-xs font-bold text-[#1E88E5] dark:text-sky-300 transition hover:bg-sky-100"
              >
                <Instagram className="h-3.5 w-3.5" />
                <span>IG</span>
              </a>
            )}
            {branch.mapsUrl && (
              <a
                href={branch.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Maps</span>
              </a>
            )}
            {branch.reservationUrl && (
              <a
                href={branch.reservationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#236B32] px-3 text-xs font-bold text-white transition hover:brightness-110"
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                <span>Reservasi</span>
              </a>
            )}
            {branch.partnershipUrl && (
              <a
                href={branch.partnershipUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1F3142] px-3 text-xs font-bold text-white transition hover:brightness-110"
              >
                <Handshake className="h-3.5 w-3.5" />
                <span>Kerjasama</span>
              </a>
            )}
            {branch.feedbackUrl && (
              <a
                href={branch.feedbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E5A932] px-3 text-xs font-bold text-slate-950 transition hover:brightness-105"
              >
                <MessageSquareHeart className="h-3.5 w-3.5" />
                <span>Saran</span>
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
