"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  PhoneCall,
  RefreshCcw,
  ShieldAlert,
} from "lucide-react";
import {
  REFUND_PROCEDURE_STEPS,
  REFUND_STATUS_RULES,
  type RefundStatusRule,
} from "@/lib/group-policies";
import type { GroupProfileBranchView } from "@/lib/group-profile";
import {
  PublicProfileShell,
  type StaffActionTarget,
} from "./public-profile-shell";

interface RefundPolicyViewProps {
  branches: ReadonlyArray<GroupProfileBranchView>;
  staffAction?: StaffActionTarget | null;
}

function getToneClasses(tone: RefundStatusRule["tone"]): {
  badge: string;
  bar: string;
  eligibility: string;
} {
  switch (tone) {
    case "sky":
      return {
        badge:
          "bg-[#EBF5FF] text-[#1E88E5] border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
        bar: "bg-[#1E88E5]",
        eligibility: "text-[#1E88E5] dark:text-sky-300",
      };
    case "amber":
      return {
        badge:
          "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
        bar: "bg-amber-500",
        eligibility: "text-amber-700 dark:text-amber-300",
      };
    case "rose":
      return {
        badge:
          "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
        bar: "bg-rose-600",
        eligibility: "text-rose-700 dark:text-rose-300",
      };
    case "slate":
    default:
      return {
        badge:
          "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
        bar: "bg-slate-500",
        eligibility: "text-slate-700 dark:text-slate-300",
      };
  }
}

export function RefundPolicyView({
  branches,
  staffAction,
}: RefundPolicyViewProps) {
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
            <RefreshCcw className="h-3.5 w-3.5" />
            <span>Kebijakan Pembatalan &amp; Refund &bull; 1621F&amp;B Group</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Ketentuan Refund &amp; Pembatalan Pesanan
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
            Kebijakan pengembalian dana dan pembatalan transaksi di seluruh cabang
            1621F&amp;B Group mengikuti status order resmi pada sistem POS
            sehingga adil, transparan, dan tercatat pada jejak audit.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        {/* Ringkasan Prinsip Penting */}
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 p-5 sm:p-6 flex items-start gap-3.5">
          <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h2 className="text-sm sm:text-base font-extrabold text-amber-900 dark:text-amber-200">
              Ketentuan Utama Pesanan yang Sudah Disajikan (SERVED)
            </h2>
            <p className="text-xs sm:text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
              Pesanan yang sudah selesai diantar ke meja (<strong>SERVED</strong>)
              hanya dapat dibatalkan atau di-refund oleh <strong>Owner</strong>,
              dan <strong>khusus untuk kesalahan dari pihak outlet</strong>{" "}
              (misalnya salah menu atau kendala kualitas sajian). Kesalahan
              pemilihan menu atau perubahan pikiran dari pihak pelanggan setelah
              pesanan disajikan tidak dapat di-refund.
            </p>
          </div>
        </div>

        {/* Matriks Status Order POS */}
        <div className="space-y-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
              Aturan Berdasarkan Status Pesanan
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Setiap transaksi memiliki status terpantau dari awal pemesanan
              hingga penyajian.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {REFUND_STATUS_RULES.map((rule) => {
              const tone = getToneClasses(rule.tone);
              return (
                <article
                  key={rule.statusBadge}
                  className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col"
                >
                  <div className={`h-1.5 w-full ${tone.bar}`} />
                  <div className="p-5 sm:p-6 space-y-3.5 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-extrabold tracking-wide ${tone.badge}`}
                      >
                        STATUS: {rule.statusBadge}
                      </span>
                      <span className={`text-xs font-bold ${tone.eligibility}`}>
                        {rule.eligibility}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {rule.title}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                        Wewenang: {rule.actor}
                      </p>
                    </div>

                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rule.summary}
                    </p>

                    <ul className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                      {rule.details.map((detail) => (
                        <li
                          key={detail}
                          className="flex items-start gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
                        >
                          <CheckCircle2 className="h-4 w-4 text-[#1E88E5] shrink-0 mt-0.5" />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Prosedur Pengajuan Refund */}
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                Alur Pengajuan Pembatalan &amp; Refund di Cabang
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Setiap refund wajib mencantumkan alasan resmi dan tercatat pada
                laporan harian cabang.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {REFUND_PROCEDURE_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/50 p-4 sm:p-5 space-y-2"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E88E5] text-xs font-extrabold text-white">
                  {item.step}
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Tautan Terkait */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Link
            href="/syarat-ketentuan"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs transition hover:border-[#1E88E5]/60"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                <FileText className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                  Lihat Syarat &amp; Ketentuan
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Aturan lengkap penggunaan QR meja, harga, pajak, &amp; sesi.
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#1E88E5] shrink-0" />
          </Link>

          <Link
            href="/kontak"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs transition hover:border-[#1E88E5]/60"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                <PhoneCall className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                  Hubungi Cabang Terkait
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Akses alamat, WhatsApp, &amp; kontak pengelola tiap cabang.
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
