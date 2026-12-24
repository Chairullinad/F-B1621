export interface BusinessTipsProduct {
  name: string;
  dailySuggestedStock: number;
  weeklySuggestedStock: number;
  soldQty?: number;
  totalSales?: number;
}

export interface BusinessTipsProductCandidate {
  name: string;
  sales: number;
  qty: number;
}

/**
 * Menghitung saran stok harian dari target stok mingguan (pembulatan ke atas, minimal 1 porsi/hari)
 * agar angka harian tetap konsisten dengan target stok 7 hari.
 */
export function computeDailySuggestedStock(weeklySuggestedStock: number): number {
  if (!Number.isFinite(weeklySuggestedStock) || weeklySuggestedStock <= 0) {
    return 1;
  }
  return Math.max(1, Math.ceil(weeklySuggestedStock / 7));
}

export function buildBusinessTipsProduct(
  name: string,
  weeklySuggestedStock: number,
  extra?: { soldQty?: number; totalSales?: number }
): BusinessTipsProduct {
  const normalizedWeekly =
    Number.isFinite(weeklySuggestedStock) && weeklySuggestedStock > 0
      ? Math.max(1, Math.round(weeklySuggestedStock))
      : 1;

  return {
    name,
    dailySuggestedStock: computeDailySuggestedStock(normalizedWeekly),
    weeklySuggestedStock: normalizedWeekly,
    ...(extra?.soldQty !== undefined ? { soldQty: extra.soldQty } : {}),
    ...(extra?.totalSales !== undefined ? { totalSales: extra.totalSales } : {}),
  };
}

/**
 * Menyusun daftar hingga 5 Menu Terlaris & 5 Menu Kurang Laris murni dari data
 * penjualan & katalog outlet pada periode filter aktif (tanpa fallback dummy).
 */
export function buildBusinessTipsProducts(params: {
  topSortedProducts: ReadonlyArray<BusinessTipsProductCandidate>;
  allProducts: ReadonlyArray<BusinessTipsProductCandidate>;
  catalogProductNames?: ReadonlyArray<string>;
  periodDays?: number;
}): {
  topProducts: BusinessTipsProduct[];
  bottomProducts: BusinessTipsProduct[];
} {
  const safeDays = Math.max(
    1,
    Number.isFinite(params.periodDays) ? Math.round(params.periodDays ?? 1) : 1
  );

  // Gabungkan kandidat penjualan nyata (urutkan qty terjual terbanyak, lalu omzet tertinggi)
  const soldByNormalizedName = new Map<string, BusinessTipsProductCandidate>();
  for (const item of [...params.allProducts, ...params.topSortedProducts]) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const prev = soldByNormalizedName.get(key);
    if (!prev || item.qty > prev.qty || item.sales > prev.sales) {
      soldByNormalizedName.set(key, {
        name: cleanName,
        qty: Math.max(0, Number(item.qty ?? 0)),
        sales: Math.max(0, Number(item.sales ?? 0)),
      });
    }
  }

  const soldSortedDesc = Array.from(soldByNormalizedName.values())
    .filter((p) => p.qty > 0)
    .sort((a, b) => b.qty - a.qty || b.sales - a.sales || a.name.localeCompare(b.name, "id"));

  const topSlice = soldSortedDesc.slice(0, 5);
  const tipsTop: BusinessTipsProduct[] = topSlice.map((p) => {
    const avgDaily = p.qty / safeDays;
    const weeklyTarget = Math.max(7, Math.ceil(avgDaily * 7));
    return buildBusinessTipsProduct(p.name, weeklyTarget, {
      soldQty: p.qty,
      totalSales: p.sales,
    });
  });

  // Susun kandidat Kurang Laris: seluruh menu aktif (termasuk yang terjual 0 pada periode filter)
  const allCandidatesMap = new Map<string, BusinessTipsProductCandidate>(
    soldByNormalizedName
  );
  const soldKeys = Array.from(soldByNormalizedName.keys());
  for (const rawName of params.catalogProductNames ?? []) {
    const cleanName = rawName.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const alreadySoldExactOrVariant =
      allCandidatesMap.has(key) ||
      soldKeys.some((sk) => sk.startsWith(`${key} (`));
    if (!alreadySoldExactOrVariant) {
      allCandidatesMap.set(key, { name: cleanName, qty: 0, sales: 0 });
    }
  }

  const topNamesSet = new Set(topSlice.map((p) => p.name.toLowerCase()));
  const allCandidates = Array.from(allCandidatesMap.values());
  const nonTopCandidates = allCandidates.filter(
    (p) => !topNamesSet.has(p.name.toLowerCase())
  );
  const bottomPool =
    nonTopCandidates.length > 0 ? nonTopCandidates : allCandidates;

  const tipsBottom: BusinessTipsProduct[] = [...bottomPool]
    .sort((a, b) => a.qty - b.qty || a.sales - b.sales || a.name.localeCompare(b.name, "id"))
    .slice(0, 5)
    .map((p) => {
      if (p.qty <= 0) {
        return buildBusinessTipsProduct(p.name, 1, {
          soldQty: 0,
          totalSales: 0,
        });
      }
      const avgDaily = p.qty / safeDays;
      const weeklyTarget = Math.max(1, Math.ceil(avgDaily * 7));
      return buildBusinessTipsProduct(p.name, weeklyTarget, {
        soldQty: p.qty,
        totalSales: p.sales,
      });
    });

  return {
    topProducts: tipsTop,
    bottomProducts: tipsBottom,
  };
}
