"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, RefreshCw, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { DateRangeFilter } from "@/components/dashboard/date-range-filter";
import { DailySubtotalCard } from "@/components/shared/daily-subtotal-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRupiah, roundRupiah } from "@/lib/money";
import { summarizeAmountByWibDay } from "@/lib/report-daily";
import { getDefaultTodayRangeWIB } from "@/lib/shift-closing";
import {
  approveOrRejectStockOpnameAction,
  submitBlindStockOpnameAction,
  syncIngredientStorageStockAction,
  type StockOpnamePageData,
} from "@/server/inventory";

interface LocationDraftEntry {
  gudang: string;
  dapur: string;
  bar: string;
}

interface StoredOpnameDraft {
  counts: Record<string, string>;
  locationCounts: Record<string, LocationDraftEntry>;
  useLocationBreakdown: Record<string, boolean>;
  signature: string;
  notes: string;
  savedAt: string;
}

export function OpnameManager({
  initialData,
}: {
  initialData: StockOpnamePageData;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const draftStorageKey = `1621_opname_draft_v1_${initialData.outletId}`;

  const [counts, setCounts] = React.useState<Record<string, string>>({});
  const [locationCounts, setLocationCounts] = React.useState<
    Record<string, LocationDraftEntry>
  >({});
  const [useLocationBreakdown, setUseLocationBreakdown] = React.useState<
    Record<string, boolean>
  >({});
  const [signature, setSignature] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [successPopup, setSuccessPopup] = React.useState<{
    title: string;
    message: string;
  } | null>(null);
  const [opnamePhase, setOpnamePhase] = React.useState<
    "opening" | "closing" | "general"
  >("opening");
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedCategory, setSelectedCategory] = React.useState("all");
  const [opnameDateFilter, setOpnameDateFilter] = React.useState<{
    startDate: string;
    endDate: string;
  } | null>(() => getDefaultTodayRangeWIB());

  const filteredOpnames = React.useMemo(() => {
    if (!opnameDateFilter) return initialData.opnames;
    return initialData.opnames.filter(
      (opn) =>
        opn.opname_date >= opnameDateFilter.startDate &&
        opn.opname_date <= opnameDateFilter.endDate
    );
  }, [initialData.opnames, opnameDateFilter]);

  const opnameDailySummary = React.useMemo(
    () =>
      summarizeAmountByWibDay(
        filteredOpnames,
        (opn) => opn.opname_date,
        (opn) => opn.total_variance_amount
      ),
    [filteredOpnames]
  );

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredOpnameDraft>;
      if (parsed.counts && typeof parsed.counts === "object") {
        setCounts(parsed.counts);
      }
      if (parsed.locationCounts && typeof parsed.locationCounts === "object") {
        setLocationCounts(parsed.locationCounts);
      }
      if (
        parsed.useLocationBreakdown &&
        typeof parsed.useLocationBreakdown === "object"
      ) {
        setUseLocationBreakdown(parsed.useLocationBreakdown);
      }
      if (typeof parsed.signature === "string" && parsed.signature.trim()) {
        setSignature(parsed.signature);
      }
      if (typeof parsed.notes === "string") {
        setNotes(parsed.notes);
      }
      if (typeof parsed.savedAt === "string") {
        setDraftSavedAt(parsed.savedAt);
      }
    } catch {
      // Abaikan error parse storage
    }
  }, [draftStorageKey]);

  const categories = React.useMemo(() => {
    const set = new Set(initialData.ingredients.map((i) => i.category));
    return Array.from(set).sort();
  }, [initialData.ingredients]);

  const filteredIngredients = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialData.ingredients.filter((ing) => {
      if (selectedCategory !== "all" && ing.category !== selectedCategory) {
        return false;
      }
      if (q && !ing.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [initialData.ingredients, searchQuery, selectedCategory]);

  const totalItems = initialData.ingredients.length;
  const filledCount = initialData.ingredients.filter((ing) =>
    Boolean(counts[ing.id]?.trim())
  ).length;
  const progressPct =
    totalItems > 0 ? Math.round((filledCount / totalItems) * 100) : 0;

  function persistDraftToLocalStorage(
    nextCounts: Record<string, string>,
    nextLocs: Record<string, LocationDraftEntry>,
    nextFlags: Record<string, boolean>,
    nextSignature: string,
    nextNotes: string
  ) {
    try {
      const nowIso = new Date().toISOString();
      const payload: StoredOpnameDraft = {
        counts: nextCounts,
        locationCounts: nextLocs,
        useLocationBreakdown: nextFlags,
        signature: nextSignature,
        notes: nextNotes,
        savedAt: nowIso,
      };
      window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
      setDraftSavedAt(nowIso);
    } catch {
      // Abaikan bila localStorage terbatas
    }
  }

  function handleCountChange(id: string, value: string) {
    setCounts((prev) => {
      const next = { ...prev, [id]: value };
      persistDraftToLocalStorage(
        next,
        locationCounts,
        useLocationBreakdown,
        signature,
        notes
      );
      return next;
    });
  }

  function handleLocationPartChange(
    id: string,
    part: keyof LocationDraftEntry,
    value: string
  ) {
    setLocationCounts((prev) => {
      const cur = prev[id] ?? { gudang: "", dapur: "", bar: "" };
      const updatedEntry: LocationDraftEntry = { ...cur, [part]: value };
      const nextLocs = { ...prev, [id]: updatedEntry };

      const sum =
        (Number(updatedEntry.gudang) || 0) +
        (Number(updatedEntry.dapur) || 0) +
        (Number(updatedEntry.bar) || 0);
      const hasAny =
        updatedEntry.gudang.trim() !== "" ||
        updatedEntry.dapur.trim() !== "" ||
        updatedEntry.bar.trim() !== "";
      const nextTotalStr = hasAny ? String(Number(sum.toFixed(3))) : "";

      setCounts((prevCounts) => {
        const nextCounts = { ...prevCounts, [id]: nextTotalStr };
        persistDraftToLocalStorage(
          nextCounts,
          nextLocs,
          useLocationBreakdown,
          signature,
          notes
        );
        return nextCounts;
      });
      return nextLocs;
    });
  }

  function toggleRowBreakdown(ing: StockOpnamePageData["ingredients"][number]) {
    setUseLocationBreakdown((prev) => {
      const nextVal = !prev[ing.id];
      const nextFlags = { ...prev, [ing.id]: nextVal };
      if (nextVal && !locationCounts[ing.id]) {
        const initLoc: LocationDraftEntry = {
          gudang: String(ing.storage_stock.gudang),
          dapur: String(ing.storage_stock.dapur),
          bar: String(ing.storage_stock.bar),
        };
        setLocationCounts((prevLocs) => ({ ...prevLocs, [ing.id]: initLoc }));
      }
      persistDraftToLocalStorage(
        counts,
        locationCounts,
        nextFlags,
        signature,
        notes
      );
      return nextFlags;
    });
  }

  function handleSaveDraft() {
    if (!signature.trim() || signature.trim().length < 2) {
      toast.error("TTD Digital / Nama Pemeriksa wajib diisi (minimal 2 karakter).");
      return;
    }
    persistDraftToLocalStorage(
      counts,
      locationCounts,
      useLocationBreakdown,
      signature,
      notes
    );
    const msg = `Draft Stock Opname (${filledCount}/${totalItems} bahan) berhasil disimpan oleh ${signature.trim()}.`;
    toast.success(msg);
    setSuccessPopup({
      title: "Draft Stock Opname Tersimpan",
      message: msg,
    });
  }

  function handleResetDraft() {
    setCounts({});
    setLocationCounts({});
    setUseLocationBreakdown({});
    setSignature("");
    setNotes("");
    setDraftSavedAt(null);
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // Abaikan
    }
    toast.info("Draft hitungan opname dibersihkan.");
  }

  function handleSubmitOpname(autoApprove: boolean) {
    if (filledCount < totalItems) {
      toast.error(
        `Masih ada ${totalItems - filledCount} bahan baku yang belum dihitung fisik!`
      );
      return;
    }
    if (!signature.trim() || signature.trim().length < 2) {
      toast.error("TTD Digital / Nama Pemeriksa wajib diisi (tidak boleh kosong).");
      return;
    }

    startTransition(async () => {
      const payload = initialData.ingredients.map((ing) => {
        const useLoc = Boolean(useLocationBreakdown[ing.id]);
        const loc = locationCounts[ing.id];
        if (useLoc && loc) {
          const gudangQty = Number(loc.gudang || 0);
          const dapurQty = Number(loc.dapur || 0);
          const barQty = Number(loc.bar || 0);
          return {
            ingredientId: ing.id,
            physicalQty: Number((gudangQty + dapurQty + barQty).toFixed(3)),
            gudangQty,
            dapurQty,
            barQty,
          };
        }
        return {
          ingredientId: ing.id,
          physicalQty: Number(counts[ing.id] ?? 0),
        };
      });

      const res = await submitBlindStockOpnameAction({
        opnamePhase,
        counts: payload,
        notes,
        digitalSignature: signature.trim(),
        autoApprove,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setSuccessPopup({
        title: "Stock Opname Berhasil Disimpan",
        message: res.message,
      });
      handleResetDraft();
      router.refresh();
    });
  }

  function handleDecision(opnameId: string, decision: "approved" | "rejected") {
    startTransition(async () => {
      const res = await approveOrRejectStockOpnameAction({
        opnameId,
        decision,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  function handleSyncLocations(mode: "total_to_location" | "location_to_total") {
    startTransition(async () => {
      const res = await syncIngredientStorageStockAction({ mode });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Header (Blind Count Mode + Sinkronisasi Lokasi) */}
      <div className="rounded-xl bg-[#1E88E5] p-5 text-white shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">
              Stock Opname — Hitung Stok &amp; Sinkronisasi Inventory
            </h3>
            <div className="mt-1">
              <a
                href="/api/export/inventory?scope=outlet&dataset=opname"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 text-xs font-bold text-white transition"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export Excel SO (.xlsx)
              </a>
            </div>
            <p className="mt-1.5 text-xs text-sky-50 sm:text-sm">
              Isi Qty Fisik langsung atau aktifkan rincian{" "}
              <strong>Gudang + Dapur + Bar</strong> per bahan. Saat disetujui,{" "}
              <strong>Stok Total, Lokasi G/D/B, &amp; Stok Menu (BOM)</strong>{" "}
              otomatis tersinkron.
            </p>
          </div>
          {draftSavedAt && (
            <span className="rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold">
              Draft tersimpan lokal
            </span>
          )}
        </div>
        <div className="mt-3 text-xs font-semibold">
          Progress Hitung Fisik:{" "}
          <strong>
            {filledCount}/{totalItems}
          </strong>{" "}
          ({progressPct}%)
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/30">
            <div
              className="h-full bg-white transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Banner Sinkronisasi Stok Total vs Lokasi G/D/B */}
      {initialData.unsyncedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 p-4 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
          <div>
            <p className="font-bold">
              Terdeteksi {initialData.unsyncedCount} bahan baku dengan rincian{" "}
              Gudang/Dapur/Bar belum sinkron terhadap Stok Total.
            </p>
            <p className="mt-0.5 text-xs opacity-90">
              Pilih sinkronkan dari hasil Opname/Stok Total ke lokasi, atau hitung ulang Stok Total dari penjumlahan G+D+B.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() => handleSyncLocations("total_to_location")}
              className="min-h-10 bg-amber-600 text-white hover:bg-amber-700 font-semibold"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Sinkronkan Lokasi ke Stok Total
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => handleSyncLocations("location_to_total")}
              className="min-h-10 font-semibold"
            >
              Hitung Stok Total = G+D+B
            </Button>
          </div>
        </div>
      )}

      {/* Filter & Pencarian */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari bahan baku opname..."
            className="min-h-10 pl-9"
          />
        </div>
        <select
          aria-label="Filter kategori opname"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="min-h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100"
        >
          <option value="all">Semua Kategori ({totalItems})</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending || filledCount === 0}
          onClick={handleResetDraft}
          className="min-h-10 text-xs"
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Reset Draft
        </Button>
      </div>

      {/* Tabel Input Blind Count */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-500 dark:text-slate-400">
                <th className="px-3 py-2.5">Bahan Baku &amp; Sinkron</th>
                <th className="px-3 py-2.5">Kategori</th>
                <th className="px-3 py-2.5">Satuan</th>
                <th className="px-3 py-2.5">Qty Fisik / Hitung G+D+B</th>
                <th className="px-3 py-2.5">Selisih vs Sistem</th>
                <th className="px-3 py-2.5 text-right">Nilai Rupiah Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredIngredients.map((ing) => {
                const rawVal = counts[ing.id];
                const hasVal = rawVal !== undefined && rawVal.trim() !== "";
                const phys = hasVal ? Number(rawVal) : null;
                const selisih =
                  phys !== null
                    ? Number((phys - ing.system_stock).toFixed(2))
                    : null;
                const nilai =
                  selisih !== null
                    ? roundRupiah(selisih * ing.unit_cost)
                    : null;
                const showLoc = Boolean(useLocationBreakdown[ing.id]);
                const loc = locationCounts[ing.id] ?? {
                  gudang: "",
                  dapur: "",
                  bar: "",
                };

                return (
                  <tr
                    key={ing.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {ing.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span
                          className={
                            ing.is_synced
                              ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                              : "text-amber-700 dark:text-amber-400 font-semibold"
                          }
                        >
                          {ing.is_synced ? "Sinkron" : "Perlu Sinkron"}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleRowBreakdown(ing)}
                          className="text-[#1E88E5] hover:underline font-semibold cursor-pointer"
                        >
                          {showLoc ? "Input Total Langsung" : "+ Rincian G/D/B"}
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {ing.category}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {ing.unit}
                    </td>
                    <td className="px-3 py-2.5">
                      {showLoc ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="text-[10px] font-semibold text-slate-500">
                            G:
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={loc.gudang}
                              onChange={(e) =>
                                handleLocationPartChange(
                                  ing.id,
                                  "gudang",
                                  e.target.value
                                )
                              }
                              className="ml-1 w-16 rounded border border-sky-400 bg-sky-50 dark:bg-sky-950/40 px-1.5 py-1 text-center text-xs font-bold"
                            />
                          </label>
                          <label className="text-[10px] font-semibold text-slate-500">
                            D:
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={loc.dapur}
                              onChange={(e) =>
                                handleLocationPartChange(
                                  ing.id,
                                  "dapur",
                                  e.target.value
                                )
                              }
                              className="ml-1 w-16 rounded border border-sky-400 bg-sky-50 dark:bg-sky-950/40 px-1.5 py-1 text-center text-xs font-bold"
                            />
                          </label>
                          <label className="text-[10px] font-semibold text-slate-500">
                            B:
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={loc.bar}
                              onChange={(e) =>
                                handleLocationPartChange(
                                  ing.id,
                                  "bar",
                                  e.target.value
                                )
                              }
                              className="ml-1 w-16 rounded border border-sky-400 bg-sky-50 dark:bg-sky-950/40 px-1.5 py-1 text-center text-xs font-bold"
                            />
                          </label>
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                            = {rawVal || "0"}
                          </span>
                        </div>
                      ) : (
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={rawVal ?? ""}
                          onChange={(e) =>
                            handleCountChange(ing.id, e.target.value)
                          }
                          placeholder="?"
                          className="w-28 rounded-lg border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-center text-sm font-extrabold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {selisih === null ? (
                        <span className="text-slate-400">—</span>
                      ) : Math.abs(selisih) < 0.05 ? (
                        <span className="inline-block rounded-lg bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          Sesuai
                        </span>
                      ) : selisih < 0 ? (
                        <span className="inline-block rounded-lg bg-red-100 dark:bg-red-950/60 px-2.5 py-1 text-xs font-bold text-red-800 dark:text-red-300">
                          {selisih} {ing.unit} (kurang)
                        </span>
                      ) : (
                        <span className="inline-block rounded-lg bg-amber-100 dark:bg-amber-950/60 px-2.5 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">
                          +{selisih} {ing.unit} (lebih)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold">
                      {nilai === null ? (
                        "—"
                      ) : nilai < 0 ? (
                        <span className="text-red-600 dark:text-red-400">
                          - {formatRupiah(Math.abs(nilai))}
                        </span>
                      ) : nilai > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          + {formatRupiah(nilai)}
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Rp 0
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer Submit Opname */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Sesi Stock Opname
            </label>
            <select
              aria-label="Sesi Stock Opname"
              value={opnamePhase}
              onChange={(e) =>
                setOpnamePhase(
                  e.target.value as "opening" | "closing" | "general"
                )
              }
              className="min-h-11 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="opening">Opname Awal Shift</option>
              <option value="closing">Opname Akhir Shift</option>
              <option value="general">Opname Umum</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              TTD Digital / Nama Pemeriksa
            </label>
            <Input
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder="Wajib isi nama lengkap pemeriksa..."
              className="w-56"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Catatan Opname (Opsional)
            </label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Opname tutup shift malam"
              className="w-64"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleSaveDraft}
            disabled={isPending}
            className="min-h-11"
          >
            Simpan Draft
          </Button>
          <Button
            type="button"
            variant={initialData.currentRole === "owner" ? "outline" : "default"}
            disabled={isPending}
            onClick={() => handleSubmitOpname(false)}
            className={`min-h-11 ${
              initialData.currentRole === "owner"
                ? ""
                : "bg-[#1E88E5] text-white hover:bg-[#1976D2]"
            }`}
          >
            {isPending ? "Mengirim..." : "Submit Stock Opname"}
          </Button>
          {initialData.currentRole === "owner" && (
            <Button
              type="button"
              disabled={isPending}
              onClick={() => handleSubmitOpname(true)}
              className="min-h-11 bg-emerald-700 text-white hover:bg-emerald-800 font-bold"
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {isPending ? "Menyinkronkan..." : "Submit & Langsung Sinkronkan Stok"}
            </Button>
          )}
        </div>
      </div>

      {/* Daftar Riwayat & Approval Opname (Owner) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Riwayat &amp; Approval Stock Opname ({filteredOpnames.length})
          </h3>
          <DateRangeFilter
            startDate={opnameDateFilter?.startDate ?? ""}
            endDate={opnameDateFilter?.endDate ?? ""}
            hasActiveCustomRange={Boolean(opnameDateFilter)}
            onApply={(range) => setOpnameDateFilter(range)}
            onReset={() => setOpnameDateFilter(getDefaultTodayRangeWIB())}
          />
        </div>
        {filteredOpnames.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Belum ada dokumen Stock Opname pada periode tersebut.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredOpnames.map((opn) => (
              <div
                key={opn.id}
                className={`rounded-xl border p-4 ${
                  opn.status === "waiting_approval"
                    ? "border-amber-300 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/30"
                    : opn.status === "approved"
                      ? "border-emerald-200 bg-emerald-50/30 dark:border-emerald-800 dark:bg-emerald-950/30"
                      : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {opn.opname_no}
                      </span>
                      <span className="rounded-full bg-sky-100 dark:bg-sky-950/70 px-2.5 py-0.5 text-[11px] font-bold text-[#1E88E5] dark:text-sky-300">
                        {opn.opname_phase === "opening"
                          ? "Opname Awal"
                          : opn.opname_phase === "closing"
                            ? "Opname Akhir"
                            : "Opname Umum"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          opn.status === "waiting_approval"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                            : opn.status === "approved"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                              : "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300"
                        }`}
                      >
                        {opn.status === "waiting_approval"
                          ? "Menunggu Approval Owner"
                          : opn.status === "approved"
                            ? "Approved & Stok Tersinkron"
                            : "Ditolak"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Tanggal: {opn.opname_date} • Pemeriksa:{" "}
                      <strong>{opn.submitted_by_name}</strong> (TTD:{" "}
                      {opn.digital_signature})
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Total Selisih Nilai
                    </div>
                    <div
                      className={`text-base font-extrabold ${
                        opn.total_variance_amount < 0
                          ? "text-red-600 dark:text-red-400"
                          : opn.total_variance_amount > 0
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {opn.total_variance_amount < 0
                        ? `- ${formatRupiah(Math.abs(opn.total_variance_amount))}`
                        : formatRupiah(opn.total_variance_amount)}
                    </div>
                  </div>
                </div>

                {opn.status === "waiting_approval" &&
                initialData.currentRole === "owner" ? (
                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleDecision(opn.id, "approved")}
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      ✓ Approve &amp; Sinkronkan Stok + Jurnal
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={isPending}
                      onClick={() => handleDecision(opn.id, "rejected")}
                    >
                      ✖ Tolak
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}

        <DailySubtotalCard
          title="Subtotal Selisih Stock Opname Per Hari & Grand Total"
          subtitle={
            opnameDateFilter
              ? `Periode ${opnameDateFilter.startDate} s/d ${opnameDateFilter.endDate}`
              : "Semua periode opname"
          }
          columns={[
            { key: "count", label: "Dokumen Opname", align: "right" },
            { key: "subtotal", label: "Sub Total Selisih", align: "right" },
          ]}
          rows={opnameDailySummary.days.map((d) => ({
            dateYmd: d.dateYmd,
            cells: {
              count: { text: `${d.count} dokumen`, tone: "muted" },
              subtotal: {
                text:
                  d.subtotalAmount < 0
                    ? `- ${formatRupiah(Math.abs(d.subtotalAmount))}`
                    : formatRupiah(d.subtotalAmount),
                tone:
                  d.subtotalAmount < 0
                    ? "negative"
                    : d.subtotalAmount > 0
                      ? "positive"
                      : "default",
              },
            },
          }))}
          grandTotalLabel={`GRAND TOTAL (${opnameDailySummary.days.length} HARI)`}
          grandTotalCells={{
            count: {
              text: `${opnameDailySummary.grandTotalCount} dokumen`,
              tone: "muted",
            },
            subtotal: {
              text:
                opnameDailySummary.grandTotalAmount < 0
                  ? `- ${formatRupiah(Math.abs(opnameDailySummary.grandTotalAmount))}`
                  : formatRupiah(opnameDailySummary.grandTotalAmount),
              tone:
                opnameDailySummary.grandTotalAmount < 0
                  ? "negative"
                  : opnameDailySummary.grandTotalAmount > 0
                    ? "positive"
                    : "default",
            },
          }}
        />
      </div>

      {/* Pop-up Berhasil Simpan Stock Opname */}
      {successPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                  {successPopup.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {successPopup.message}
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => setSuccessPopup(null)}
                className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5"
              >
                OK
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
