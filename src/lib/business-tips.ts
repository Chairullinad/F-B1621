export interface BusinessTipsProduct {
  name: string;
  dailySuggestedStock: number;
  weeklySuggestedStock: number;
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
  weeklySuggestedStock: number
): BusinessTipsProduct {
  const normalizedWeekly =
    Number.isFinite(weeklySuggestedStock) && weeklySuggestedStock > 0
      ? Math.max(1, Math.round(weeklySuggestedStock))
      : 1;

  return {
    name,
    dailySuggestedStock: computeDailySuggestedStock(normalizedWeekly),
    weeklySuggestedStock: normalizedWeekly,
  };
}

/**
 * Menyusun daftar 5 Menu Terlaris & 5 Menu Kurang Laris lengkap dengan
 * Saran Stok Harian dan Saran Stok Mingguan.
 */
export function buildBusinessTipsProducts(params: {
  topSortedProducts: ReadonlyArray<BusinessTipsProductCandidate>;
  allProducts: ReadonlyArray<BusinessTipsProductCandidate>;
  outletName: string;
}): {
  topProducts: BusinessTipsProduct[];
  bottomProducts: BusinessTipsProduct[];
} {
  let tipsTop: BusinessTipsProduct[] = [];
  let tipsBottom: BusinessTipsProduct[] = [];

  if (params.topSortedProducts.length >= 2) {
    tipsTop = params.topSortedProducts
      .slice(0, 5)
      .map((p) =>
        buildBusinessTipsProduct(
          p.name,
          Math.max(15, Math.round(p.qty * 3.5 + 20))
        )
      );

    tipsBottom = [...params.allProducts]
      .sort((a, b) => a.sales - b.sales)
      .slice(0, 5)
      .map((p) =>
        buildBusinessTipsProduct(
          p.name,
          Math.max(1, Math.min(5, Math.round(p.qty * 0.5 + 1)))
        )
      );
  }

  if (tipsTop.length < 5) {
    const upperOutlet = params.outletName.toUpperCase();
    const isSaiko =
      upperOutlet.includes("RAMEN") || upperOutlet.includes("SAIKO");

    const topSeeds: ReadonlyArray<[string, number]> = isSaiko
      ? [
          ["Tori Paitan Beef", 236],
          ["Ultimate Saikoro Ramen", 178],
          ["Tori Paitan Katsu", 149],
          ["Shoyu Beef Ramen", 103],
          ["Tori Paitan Karage", 106],
        ]
      : [
          ["Es Kopi Susu Gula Aren", 245],
          ["Signature Cafe Latte", 182],
          ["Butter Croissant", 154],
          ["Truffle Fries with Mayo", 112],
          ["Americano Double Shot", 98],
        ];

    const bottomSeeds: ReadonlyArray<[string, number]> = [
      ["Caffe Mocca Hot", 1],
      ["Daily Latte Hot", 1],
      ["Legit Ice", 1],
      ["Salted Caramel Hot", 1],
      ["Latte Hot", 2],
    ];

    tipsTop = topSeeds.map(([name, weekly]) =>
      buildBusinessTipsProduct(name, weekly)
    );
    tipsBottom = bottomSeeds.map(([name, weekly]) =>
      buildBusinessTipsProduct(name, weekly)
    );
  }

  return {
    topProducts: tipsTop,
    bottomProducts: tipsBottom,
  };
}
