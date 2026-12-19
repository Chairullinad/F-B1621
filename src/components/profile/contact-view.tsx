"use client";

import * as React from "react";
import {
  Building2,
  CalendarCheck,
  Clock,
  ExternalLink,
  Handshake,
  Instagram,
  MapPin,
  MessageCircle,
  MessageSquareHeart,
  Phone,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import type { GroupProfileBranchView } from "@/lib/group-profile";
import {
  PublicProfileShell,
  type StaffActionTarget,
} from "./public-profile-shell";

interface ContactViewProps {
  branches: ReadonlyArray<GroupProfileBranchView>;
  staffAction?: StaffActionTarget | null;
}

const CONTACT_TOPICS = [
  "Reservasi Meja / Acara",
  "Informasi Menu & Jam Buka",
  "Penawaran Kerjasama / Kemitraan",
  "Kritik, Saran & Kendala Pesanan",
] as const;

export function ContactView({ branches, staffAction }: ContactViewProps) {
  const [selectedBranchId, setSelectedBranchId] = React.useState<string>(
    branches[0]?.id ?? ""
  );
  const [topic, setTopic] = React.useState<string>(CONTACT_TOPICS[0]);
  const [senderName, setSenderName] = React.useState("");
  const [messageText, setMessageText] = React.useState("");

  const activeBranch = React.useMemo(
    () => branches.find((b) => b.id === selectedBranchId) ?? branches[0] ?? null,
    [branches, selectedBranchId]
  );

  const handleDirectSend = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeBranch) return;

    const cleanName = senderName.trim() || "Pelanggan";
    const cleanMsg =
      messageText.trim() ||
      `Halo tim ${activeBranch.name}, saya ingin menanyakan seputar ${topic}.`;
    const composedText = `Halo ${activeBranch.name} (1621F&B Group),\nNama: ${cleanName}\nKeperluan: ${topic}\nPesan: ${cleanMsg}`;

    if (activeBranch.whatsappUrl) {
      const waTarget = `${activeBranch.whatsappUrl}?text=${encodeURIComponent(
        composedText
      )}`;
      window.open(waTarget, "_blank", "noopener,noreferrer");
      return;
    }

    if (topic.includes("Reservasi") && activeBranch.reservationUrl) {
      window.open(activeBranch.reservationUrl, "_blank", "noopener,noreferrer");
      return;
    }

    if (topic.includes("Kerjasama") && activeBranch.partnershipUrl) {
      window.open(activeBranch.partnershipUrl, "_blank", "noopener,noreferrer");
      return;
    }

    if (activeBranch.instagramUrl) {
      window.open(activeBranch.instagramUrl, "_blank", "noopener,noreferrer");
      toast.info(
        `Dialihkan ke Instagram resmi ${activeBranch.name} (${activeBranch.instagramHandle ?? "Instagram"}).`
      );
      return;
    }

    toast.info(
      `Saluran pesan online untuk ${activeBranch.name} belum diatur oleh Owner di POS. Silakan hubungi kasir cabang secara langsung di lokasi.`
    );
  };

  return (
    <PublicProfileShell branches={branches} staffAction={staffAction}>
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#D2E8FE] via-[#DFEEFE] to-[#EDF5FF] dark:from-[#0b1322] dark:via-[#0f172a] dark:to-[#090d16] border-b border-sky-200/70 dark:border-slate-800">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30 dark:opacity-15"
          style={{
            backgroundImage:
              "radial-gradient(rgba(30, 136, 229, 0.18) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />
        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-12 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/90 dark:border-sky-800 bg-white/90 dark:bg-slate-900/90 px-3.5 py-1.5 text-xs font-bold text-[#1E88E5] dark:text-sky-300 shadow-2xs">
            <Phone className="h-3.5 w-3.5" />
            <span>Direktori Kontak Resmi &bull; 1621F&amp;B Group</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Hubungi 1621F&amp;B Group &amp; Cabang Kami
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
            Temukan alamat lengkap, jam operasional WIB, tautan reservasi, serta
            saluran komunikasi resmi untuk setiap cabang di bawah naungan
            1621F&amp;B Group.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Info Pusat & Form Pesan Terarah */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Kartu Identitas Manajemen Pusat */}
          <div className="lg:col-span-5 rounded-3xl bg-[#2E3E4E] dark:bg-slate-900 border border-slate-700/70 dark:border-slate-800 p-6 sm:p-7 text-white shadow-[0_20px_45px_-16px_rgba(15,23,42,0.32)] flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo-1621group-stacked.png"
                    alt="Logo 1621F&B Group"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight">
                    1621F&amp;B Group Holding
                  </h2>
                  <p className="text-xs text-slate-300">
                    Manajemen Multi-Cabang Kuliner &amp; Kafe
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-200 leading-relaxed">
                Untuk reservasi meja, kemitraan acara, pertanyaan menu, maupun
                kendala transaksi, silakan hubungi langsung cabang tujuan Anda
                atau gunakan formulir arahkan pesan di samping.
              </p>

              <div className="space-y-3 rounded-2xl bg-white/10 border border-white/10 p-4 text-xs text-slate-200">
                <div className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-sky-300 shrink-0 mt-0.5" />
                  <span>
                    Area Operasional Utama: Metuk, Kec. Mojosongo, Kabupaten
                    Boyolali, Jawa Tengah 57322
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    Layanan Operasional Cabang: Mengikuti jam buka masing-masing
                    outlet (Zona Waktu WIB)
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Building2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
                  <span>
                    Data kontak cabang selalu disinkronkan dengan pengaturan
                    outlet aktif pada sistem POS 1621F&amp;B.
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-300 border-t border-white/10 pt-4">
              Catatan: Bila tautan khusus suatu cabang belum diisi pada portal
              POS, Anda tetap dapat menghubungi kasir cabang di lokasi atau
              akun Instagram resmi cabang.
            </div>
          </div>

          {/* Form Arahkan Pesan Cepat ke Saluran Resmi Cabang */}
          <form
            onSubmit={handleDirectSend}
            className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-xs space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                Kirim Pesan Cepat ke Cabang Tujuan
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Pilih cabang dan topik keperluan Anda untuk membuka saluran
                WhatsApp atau kanal resmi cabang terkait.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="contact-branch"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Pilih Cabang Tujuan
                </label>
                <select
                  id="contact-branch"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-semibold text-slate-800 dark:text-slate-100 focus:border-[#1E88E5] focus:outline-none"
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="contact-topic"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Topik Keperluan
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-semibold text-slate-800 dark:text-slate-100 focus:border-[#1E88E5] focus:outline-none"
                >
                  {CONTACT_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="contact-name"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Nama Anda
              </label>
              <input
                id="contact-name"
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1E88E5] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="contact-message"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Pesan / Detail Pertanyaan
              </label>
              <textarea
                id="contact-message"
                rows={3}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="Tuliskan tanggal reservasi, nomor order, atau keperluan kerjasama Anda..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#1E88E5] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Saluran tersedia:{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  {activeBranch?.whatsappUrl
                    ? `WhatsApp (${activeBranch.phone})`
                    : activeBranch?.instagramHandle
                    ? `Instagram ${activeBranch.instagramHandle}`
                    : "Layanan langsung di lokasi cabang"}
                </strong>
              </p>

              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-[#1E88E5] to-[#0284C7] px-5 text-sm font-bold text-white shadow-[0_10px_20px_-8px_rgba(30,136,229,0.5)] transition hover:from-[#1976D2] hover:to-[#0369A1] cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>Hubungi Cabang</span>
              </button>
            </div>
          </form>
        </div>

        {/* Kartu Kontak Lengkap Per Cabang */}
        <div className="space-y-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              Kontak &amp; Alamat Setiap Cabang
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Seluruh cabang dikelola di bawah standar pelayanan 1621F&amp;B
              Group.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {branches.map((branch) => (
              <article
                key={branch.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
              >
                <div
                  className="h-1.5 w-full"
                  style={{ backgroundColor: branch.themeColor }}
                />
                <div className="flex flex-1 flex-col p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-1 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={branch.logoUrl}
                        alt={branch.name}
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                        {branch.name}
                      </h3>
                      <p className="text-xs text-[#1E88E5] dark:text-sky-400 font-semibold truncate">
                        {branch.categoryLabel}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex items-start gap-2.5">
                      <MapPin className="h-4 w-4 shrink-0 text-[#1E88E5] mt-0.5" />
                      <span className="leading-relaxed">
                        {branch.address ||
                          "Alamat lengkap diatur pada profil outlet POS"}
                      </span>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Clock className="h-4 w-4 shrink-0 text-[#1E88E5] mt-0.5" />
                      <span>Jam Operasional: {branch.operatingHours}</span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 shrink-0 text-[#1E88E5]" />
                      <span>
                        {branch.phone ||
                          "Kontak telepon menunggu pembaruan Owner di POS"}
                      </span>
                    </div>

                    {branch.instagramHandle && (
                      <div className="flex items-center gap-2.5">
                        <Instagram className="h-4 w-4 shrink-0 text-[#1E88E5]" />
                        <span>{branch.instagramHandle}</span>
                      </div>
                    )}
                  </div>

                  {/* Tombol Aksi Langsung */}
                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    {branch.whatsappUrl && (
                      <a
                        href={branch.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 transition"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}

                    {branch.phone && (
                      <a
                        href={`tel:${branch.phone.replace(/[^\d+]/g, "")}`}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Telepon</span>
                      </a>
                    )}

                    {branch.instagramUrl && (
                      <a
                        href={branch.instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 px-3 text-xs font-bold text-[#1E88E5] dark:text-sky-300 hover:bg-sky-100 transition"
                      >
                        <Instagram className="h-3.5 w-3.5" />
                        <span>Instagram</span>
                      </a>
                    )}

                    {branch.mapsUrl && (
                      <a
                        href={branch.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Google Maps</span>
                      </a>
                    )}

                    {branch.reservationUrl && (
                      <a
                        href={branch.reservationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#236B32] px-3 text-xs font-bold text-white hover:brightness-110 transition"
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
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#1F3142] px-3 text-xs font-bold text-white hover:brightness-110 transition"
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
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#E5A932] px-3 text-xs font-bold text-slate-950 hover:brightness-105 transition"
                      >
                        <MessageSquareHeart className="h-3.5 w-3.5" />
                        <span>Kritik &amp; Saran</span>
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </PublicProfileShell>
  );
}
