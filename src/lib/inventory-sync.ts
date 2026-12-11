import type {
  IngredientStorageStock,
  WarehouseLocation,
} from "./types/database.ts";

export const WAREHOUSE_LOCATIONS: ReadonlyArray<WarehouseLocation> = [
  "Gudang Utama",
  "Dapur Utama",
  "Bar Minuman",
];

export type StorageLocationKey = keyof IngredientStorageStock;

export function warehouseLocationToKey(
  location: WarehouseLocation
): StorageLocationKey {
  if (location === "Dapur Utama") return "dapur";
  if (location === "Bar Minuman") return "bar";
  return "gudang";
}

export function roundQty3(val: number): number {
  return Number(Math.max(0, val).toFixed(3));
}

export function roundSignedQty3(val: number): number {
  return Number(val.toFixed(3));
}

/**
 * Menerapkan perubahan stok (`qtyDelta` positif untuk masuk, negatif untuk keluar)
 * pada lokasi Gudang/Dapur/Bar dan `current_stock` secara konsisten.
 */
export function applyLocationStockDelta(params: {
  currentStock: number;
  storageStock: Partial<IngredientStorageStock> | null | undefined;
  location: WarehouseLocation;
  qtyDelta: number;
  allowZeroFloorOnReversal?: boolean;
}): {
  ok: true;
  stockBefore: number;
  stockAfter: number;
  storageStock: IngredientStorageStock;
} | {
  ok: false;
  message: string;
} {
  const stockBefore = roundQty3(Number(params.currentStock ?? 0));
  const normalizedStorage = normalizeStorageStock(
    params.storageStock,
    stockBefore
  );
  const locKey = warehouseLocationToKey(params.location);
  const locBefore = normalizedStorage[locKey];
  const delta = roundSignedQty3(params.qtyDelta);

  if (delta < 0) {
    const qtyNeeded = Math.abs(delta);
    if (!params.allowZeroFloorOnReversal && qtyNeeded > locBefore + 0.0005) {
      return {
        ok: false,
        message: `Stok di ${params.location} tidak cukup (tersedia ${locBefore}, dibutuhkan ${qtyNeeded}).`,
      };
    }
    if (!params.allowZeroFloorOnReversal && qtyNeeded > stockBefore + 0.0005) {
      return {
        ok: false,
        message: `Total stok bahan tidak cukup (tersedia ${stockBefore}, dibutuhkan ${qtyNeeded}).`,
      };
    }
  }

  const nextLoc = roundQty3(locBefore + delta);
  const nextStorage: IngredientStorageStock = {
    ...normalizedStorage,
    [locKey]: nextLoc,
  };
  const nextTotal = roundQty3(stockBefore + delta);

  return {
    ok: true,
    stockBefore,
    stockAfter: nextTotal,
    storageStock: nextStorage,
  };
}

/**
 * Menormalkan struktur `storage_stock` agar angka Gudang, Dapur, dan Bar selalu valid non-negatif.
 */
export function normalizeStorageStock(
  raw: Partial<IngredientStorageStock> | null | undefined,
  fallbackTotal = 0
): IngredientStorageStock {
  if (!raw) {
    return {
      gudang: roundQty3(fallbackTotal),
      dapur: 0,
      bar: 0,
    };
  }
  return {
    gudang: roundQty3(Number(raw.gudang ?? 0)),
    dapur: roundQty3(Number(raw.dapur ?? 0)),
    bar: roundQty3(Number(raw.bar ?? 0)),
  };
}

/**
 * Menghitung total stok dari ketiga lokasi (Gudang + Dapur + Bar).
 */
export function sumStorageStock(
  storage: Partial<IngredientStorageStock> | null | undefined
): number {
  if (!storage) return 0;
  return roundQty3(
    Math.max(0, Number(storage.gudang ?? 0)) +
      Math.max(0, Number(storage.dapur ?? 0)) +
      Math.max(0, Number(storage.bar ?? 0))
  );
}

/**
 * Memeriksa apakah `current_stock` bahan baku sudah sinkron dengan penjumlahan Gudang + Dapur + Bar.
 */
export function computeStorageStockDiscrepancy(
  currentStock: number,
  storageStock: Partial<IngredientStorageStock> | null | undefined
): {
  storageTotal: number;
  diff: number;
  isSynced: boolean;
} {
  const cleanCurrent = roundQty3(Number(currentStock ?? 0));
  const storageTotal = sumStorageStock(storageStock);
  const diff = Number((cleanCurrent - storageTotal).toFixed(3));
  return {
    storageTotal,
    diff,
    isSynced: Math.abs(diff) < 0.005,
  };
}

/**
 * Menyelaraskan rincian `storage_stock` (Gudang, Dapur, Bar) terhadap total fisik Stock Opname:
 * - Jika operator mengisi rincian eksplisit per lokasi, gunakan nilai tersebut secara langsung.
 * - Jika operator hanya mengisi total fisik (Blind Count cepat), sesuaikan selisih secara aman
 *   agar `gudang + dapur + bar === physicalTotal` tanpa membuat saldo lokasi mana pun negatif.
 */
export function reconcileStorageStockWithPhysicalTotal(params: {
  currentStorage: Partial<IngredientStorageStock> | null | undefined;
  physicalTotal: number;
  explicitBreakdown?: Partial<IngredientStorageStock> | null;
}): IngredientStorageStock {
  const targetTotal = roundQty3(params.physicalTotal);

  if (params.explicitBreakdown) {
    const g = roundQty3(Number(params.explicitBreakdown.gudang ?? 0));
    const d = roundQty3(Number(params.explicitBreakdown.dapur ?? 0));
    const b = roundQty3(Number(params.explicitBreakdown.bar ?? 0));
    const sum = roundQty3(g + d + b);
    if (Math.abs(sum - targetTotal) < 0.005) {
      return { gudang: g, dapur: d, bar: b };
    }
    const remainder = Number((targetTotal - sum).toFixed(3));
    if (remainder >= 0) {
      return { gudang: g, dapur: roundQty3(d + remainder), bar: b };
    }
  }

  const base = normalizeStorageStock(params.currentStorage, 0);
  const baseTotal = sumStorageStock(base);

  if (baseTotal <= 0) {
    return { gudang: 0, dapur: targetTotal, bar: 0 };
  }

  let delta = Number((targetTotal - baseTotal).toFixed(3));
  if (Math.abs(delta) < 0.001) {
    return base;
  }

  if (delta > 0) {
    // Selisih lebih: tambahkan ke dapur (atau gudang bila gudang lebih dominan / dapur kosong)
    if (base.dapur > 0 || (base.gudang === 0 && base.bar === 0)) {
      return { ...base, dapur: roundQty3(base.dapur + delta) };
    }
    return { ...base, gudang: roundQty3(base.gudang + delta) };
  }

  // Selisih kurang: kurangi dari dapur -> bar -> gudang agar tidak ada saldo negatif
  let remainingReduce = Math.abs(delta);
  let dapur = base.dapur;
  let bar = base.bar;
  let gudang = base.gudang;

  const takeDapur = Math.min(dapur, remainingReduce);
  dapur = roundQty3(dapur - takeDapur);
  remainingReduce = roundQty3(remainingReduce - takeDapur);

  if (remainingReduce > 0) {
    const takeBar = Math.min(bar, remainingReduce);
    bar = roundQty3(bar - takeBar);
    remainingReduce = roundQty3(remainingReduce - takeBar);
  }

  if (remainingReduce > 0) {
    const takeGudang = Math.min(gudang, remainingReduce);
    gudang = roundQty3(gudang - takeGudang);
    remainingReduce = roundQty3(remainingReduce - takeGudang);
  }

  // Koreksi presisi floating-point 3 desimal
  const finalSum = sumStorageStock({ gudang, dapur, bar });
  delta = Number((targetTotal - finalSum).toFixed(3));
  if (Math.abs(delta) >= 0.001) {
    dapur = roundQty3(dapur + delta);
  }

  return { gudang, dapur, bar };
}
