"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  FAQ_CATEGORIES,
  filterFaqItems,
  GROUP_FAQ_ITEMS,
  type FaqCategoryKey,
} from "@/lib/group-policies";
import type { GroupProfileBranchView } from "@/lib/group-profile";
import {
  PublicProfileShell,
  type StaffActionTarget,
} from "./public-profile-shell";

interface FaqViewProps {
  branches: ReadonlyArray<GroupProfileBranchView>;
  staffAction?: StaffActionTarget | null;
}

const CATEGORY_LABEL_BY_KEY: Record<string, string> = Object.fromEntries(
  FAQ_CATEGORIES.map((c) => [c.key, c.label])
);

export function FaqView({ branches, staffAction }: FaqViewProps) {
  const [selectedCategory, setSelectedCategory] =
    React.useState<FaqCategoryKey>("semua");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(
    GROUP_FAQ_ITEMS[0]?.id ?? null
  );

  const filteredItems = React.useMemo(
    () => filterFaqItems(GROUP_FAQ_ITEMS, selectedCategory, searchQuery),
    [selectedCategory, searchQuery]
  );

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
        <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-12 text-center space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/90 dark:border-sky-800 bg-white/90 dark:bg-slate-900/90 px-3.5 py-1.5 text-xs font-bold text-[#1E88E5] dark:text-sky-300 shadow-2xs">
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Pusat Bantuan Pelanggan &bull; 1621F&amp;B Group</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Pertanyaan yang Sering Diajukan (FAQ)
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Panduan lengkap pemesanan QR meja, pembayaran QRIS dan Tunai di kasir,
            batas waktu pesanan, hingga status penyajian di seluruh cabang
            1621F&amp;B Group.
          </p>

          {/* Kolom Pencarian FAQ */}
          <div className="mx-auto max-w-xl pt-2">
            <div className="flex min-h-12 items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 shadow-[0_8px_24px_-10px_rgba(30,136,229,0.28)] focus-within:border-[#1E88E5] focus-within:ring-3 focus-within:ring-sky-500/15">
              <Search className="h-4 w-4 text-[#1E88E5] shrink-0" />
              <label htmlFor="faq-search-input" className="sr-only">
                Cari pertanyaan FAQ
              </label>
              <input
                id="faq-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kata kunci: QRIS, meja, 15 menit, pajak, struk..."
                className="w-full bg-transparent text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Accordion List */}
      <section className="mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div
          role="tablist"
          aria-label="Kategori Pertanyaan FAQ"
          className="flex flex-wrap items-center gap-2"
        >
          {FAQ_CATEGORIES.map((category) => {
            const active = selectedCategory === category.key;
            return (
              <button
                key={category.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category.key)}
                className={`inline-flex min-h-11 items-center rounded-xl px-4 text-xs sm:text-sm font-bold transition cursor-pointer ${
                  active
                    ? "bg-[#1E88E5] text-white shadow-xs"
                    : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {category.label}
              </button>
            );
          })}
        </div>

        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Pertanyaan tidak ditemukan untuk kata kunci tersebut.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Coba kata kunci lain atau lihat seluruh topik FAQ kami.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("semua");
                setSearchQuery("");
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 px-4 text-xs font-bold text-[#1E88E5] dark:text-sky-300 hover:bg-sky-100 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Tampilkan Semua FAQ</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div
                  key={item.id}
                  className={`overflow-hidden rounded-2xl border transition ${
                    isOpen
                      ? "border-[#1E88E5]/50 dark:border-sky-700 bg-white dark:bg-slate-900 shadow-[0_6px_20px_-8px_rgba(30,136,229,0.2)]"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOpenFaqId((prev) => (prev === item.id ? null : item.id))
                    }
                    aria-expanded={isOpen}
                    className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <span className="inline-flex items-center rounded-full bg-[#EBF5FF] dark:bg-sky-950/60 px-2.5 py-0.5 text-[11px] font-bold text-[#1E88E5] dark:text-sky-300">
                        {CATEGORY_LABEL_BY_KEY[item.category] ?? item.category}
                      </span>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.question}
                      </h2>
                    </div>

                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#1E88E5]" : ""
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-100 dark:border-slate-800 px-5 py-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50/50 dark:bg-slate-900/40">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Tautan Terkait ke Ketentuan Refund & Kontak */}
        <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2">
          <Link
            href="/ketentuan-refund"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs transition hover:border-[#1E88E5]/60"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF5FF] dark:bg-sky-950/60 text-[#1E88E5] dark:text-sky-300">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                  Baca Ketentuan Refund
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Aturan pembatalan order PENDING, PAID, READY, dan SERVED.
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
                <MessageSquare className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E88E5]">
                  Masih Butuh Bantuan?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lihat kontak resmi 1621F&amp;B Group &amp; masing-masing cabang.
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
