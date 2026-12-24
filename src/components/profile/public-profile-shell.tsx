"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Building2, Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import type { GroupProfileBranchView } from "@/lib/group-profile";

export interface StaffActionTarget {
  href: string;
  label: string;
}

interface PublicProfileShellProps {
  branches: ReadonlyArray<GroupProfileBranchView>;
  staffAction?: StaffActionTarget | null;
  children: React.ReactNode;
}

const PUBLIC_NAV_ITEMS = [
  { href: "/", label: "Profil & Cabang" },
  { href: "/demo", label: "Demo Aplikasi" },
  { href: "/faq", label: "FAQ" },
  { href: "/ketentuan-refund", label: "Ketentuan Refund" },
  { href: "/syarat-ketentuan", label: "Syarat & Ketentuan" },
  { href: "/kontak", label: "Kontak" },
] as const;

export function PublicProfileShell({
  branches,
  staffAction,
  children,
}: PublicProfileShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const ctaTarget: StaffActionTarget = staffAction ?? {
    href: "/login",
    label: "Masuk Staf",
  };

  const isNavActive = (href: string) => {
    if (href === "/") {
      return pathname === "/" || pathname === "/profil";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans">
      {/* Header Publik dengan Tema Konsisten POS 1621F&B */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-h-11 shrink-0"
            onClick={() => setMobileMenuOpen(false)}
          >
            <Image
              src="/logo-1621group.png"
              alt="1621F&B Group"
              width={156}
              height={44}
              className="h-9 sm:h-10 w-auto object-contain"
              priority
            />
          </Link>

          <nav
            aria-label="Navigasi Profil 1621F&B Group"
            className="hidden lg:flex items-center gap-1"
          >
            {PUBLIC_NAV_ITEMS.map((item) => {
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex min-h-11 items-center rounded-xl px-3 text-xs xl:text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#EBF5FF] text-[#1E88E5] dark:bg-sky-950/60 dark:text-sky-300 font-bold"
                      : "text-slate-600 dark:text-slate-300 hover:bg-[#EBF5FF] hover:text-[#1E88E5] dark:hover:bg-sky-950/40 dark:hover:text-sky-300"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <ThemeToggle variant="surface" className="h-11 w-11 rounded-xl" />

            <Link
              href={ctaTarget.href}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1E88E5] to-[#0284C7] px-3.5 sm:px-4 text-xs sm:text-sm font-bold text-white shadow-[0_10px_20px_-8px_rgba(30,136,229,0.5)] transition hover:from-[#1976D2] hover:to-[#0369A1] active:scale-[0.99] whitespace-nowrap"
            >
              <span>{ctaTarget.label}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={
                mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"
              }
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 lg:hidden cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 lg:hidden">
            <nav
              aria-label="Navigasi Mobile Profil 1621F&B Group"
              className="flex flex-col gap-1.5"
            >
              {PUBLIC_NAV_ITEMS.map((item) => {
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                      active
                        ? "bg-[#EBF5FF] text-[#1E88E5] dark:bg-sky-950/60 dark:text-sky-300 font-bold"
                        : "text-slate-700 dark:text-slate-200 hover:bg-[#EBF5FF] hover:text-[#1E88E5] dark:hover:bg-sky-950/40 dark:hover:text-sky-300"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      {/* Konten Utama */}
      <main className="flex-1">{children}</main>

      {/* Footer Resmi 1621F&B Group */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-3">
                <Image
                  src="/logo-1621group-stacked.png"
                  alt="Logo 1621F&B Group"
                  width={120}
                  height={64}
                  className="h-14 w-auto object-contain"
                />
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md">
                <strong>1621F&amp;B Group</strong> adalah grup kuliner modern yang
                mengintegrasikan pemesanan QR meja, kasir real-time, dapur
                terstandar, dan pengelolaan stok bahan baku dalam satu ekosistem
                POS terpadu.
              </p>
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/80 dark:border-sky-800 bg-[#EBF5FF] dark:bg-sky-950/50 px-3 py-1 text-xs font-semibold text-[#1E88E5] dark:text-sky-300">
                <Building2 className="h-3.5 w-3.5" />
                <span>Operasional Terstandar WIB (Asia/Jakarta)</span>
              </div>
            </div>

            <div className="md:col-span-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Cabang 1621F&amp;B Group
              </h2>
              <ul className="space-y-1.5">
                {branches.map((branch) => (
                  <li key={branch.id}>
                    <Link
                      href={`/#cabang-${branch.id}`}
                      className="inline-flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-[#1E88E5] dark:hover:text-sky-300 transition-colors"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: branch.themeColor }}
                      />
                      <span className="truncate">{branch.name}</span>
                      <span className="text-xs font-normal text-slate-400 dark:text-slate-500 hidden sm:inline">
                        &bull; {branch.categoryLabel}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="md:col-span-3 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Informasi &amp; Bantuan
              </h2>
              <ul className="space-y-1">
                {PUBLIC_NAV_ITEMS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`inline-flex min-h-11 items-center rounded-xl px-2.5 text-sm font-medium transition-colors ${
                        isNavActive(item.href)
                          ? "font-bold text-[#1E88E5] dark:text-sky-300"
                          : "text-slate-600 dark:text-slate-300 hover:text-[#1E88E5] dark:hover:text-sky-300"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link
                    href={ctaTarget.href}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold text-[#1E88E5] dark:text-sky-400 hover:underline"
                  >
                    <span>{ctaTarget.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 border-t border-slate-100 dark:border-slate-800 pt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <p>
              &copy; {new Date().getFullYear()} 1621F&amp;B Group. Seluruh hak
              cipta dilindungi.
            </p>
            <p>
              Informasi cabang disinkronkan langsung dengan sistem POS
              1621F&amp;B.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
