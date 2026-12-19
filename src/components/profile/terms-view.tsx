"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  HelpCircle,
  RefreshCcw,
  ShieldCheck,
} from "lucide-react";
import { TERMS_SECTIONS } from "@/lib/group-policies";
import type { GroupProfileBranchView } from "@/lib/group-profile";
import {
  PublicProfileShell,
  type StaffActionTarget,
} from "./public-profile-shell";

interface TermsViewProps {
  branches: ReadonlyArray<GroupProfileBranchView>;
  staffAction?: StaffActionTarget | null;
}

export function TermsView({ branches, staffAction }: TermsViewProps) {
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
        <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 py-10 sm:py-12 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/90 dark:border-sky-800 bg-white/90 dark:bg-slate-900/90 px-3.5 py-1.5 text-xs font-bold text-[#1E88E5] dark:text-sky-300 shadow-2xs">
            <FileText className="h-3.5 w-3.5" />
            <span>Dokumen Resmi Layanan &bull; 1621F&amp;B Group</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Syarat &amp; Ketentuan Layanan
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
            Ketentuan penggunaan platform profil dan layanan pemesanan meja QR
            (self-order) serta transaksi di seluruh cabang 1621F&amp;B Group.
          </p>

          {/* Navigasi Cepat Antar Pasal */}
          <div className="flex flex-wrap gap-2 pt-2">
            {TERMS_SECTIONS.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-sky-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#1E88E5] hover:text-[#1E88E5] transition-colors"
              >
                <span className="text-[#1E88E5] dark:text-sky-400">
                  {sec.number}.
                </span>
                <span className="truncate max-w-[200px]">{sec.title}</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Isi Pasal Syarat & Ketentuan */}
      <section className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-12 space-y-5">
        {TERMS_SECTIONS.map((sec) => (
          <article
            key={sec.id}
            id={sec.id}
            className="scroll-mt-20 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800 text-sm font-extrabold text-[#1E88E5] dark:text-sky-300">
                {sec.number}
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {sec.title}
              </h2>
            </div>

            <ul className="space-y-2.5 pl-0 sm:pl-1">
              {sec.points.map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#1E88E5] shrink-0 mt-1" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}

        {/* Catatan Kepatuhan Zona Waktu & Pembaruan */}
        <div className="rounded-2xl border border-sky-200/80 dark:border-sky-900 bg-[#EBF5FF]/70 dark:bg-sky-950/30 p-5 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-[#1E88E5] shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            Seluruh pencatatan waktu operasional mengikuti zona waktu{" "}
            <strong>Asia/Jakarta (WIB)</strong>. 1621F&amp;B Group berhak
            memperbarui ketentuan ini sewaktu-waktu menyesuaikan kebijakan
            operasional cabang yang berlaku.
          </p>
        </div>

        {/* Tautan Terkait */}
        <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
          <Link
            href="/ketentuan-refund"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs transition hover:border-[#1E88E5]/60"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                <RefreshCcw className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                  Baca Ketentuan Refund
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Rincian kelayakan pembatalan &amp; refund berdasarkan status
                  pesanan.
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#1E88E5] shrink-0" />
          </Link>

          <Link
            href="/faq"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs transition hover:border-[#1E88E5]/60"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                <HelpCircle className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                  Lihat Tanya Jawab (FAQ)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Jawaban cepat seputar QR meja, pembayaran QRIS, dan struk.
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#1E88E5] shrink-0" />
          </Link>
        </div>
      </section>
    </PublicProfileShell>
  );
}
