/**
 * src/lib/analytics-composition.ts
 * Perhitungan persentase komposisi Donut/Pie dashboard secara akurat:
 * - Tidak pernah menyisipkan angka fallback dummy (75%/25% atau curNetSales) saat salah satu slice bernilai 0.
 * - Saat total > 0, jumlah persentase seluruh slice selalu genap 100.0%.
 * - Saat total === 0, seluruh slice bernilai 0 dan persentase 0%.
 */

export interface CompositionSliceInput {
  label: string;
  value: number;
  count: number;
  color: string;
}

export interface CompositionSliceOutput extends CompositionSliceInput {
  percentage: number;
}

export function buildAccurateCompositionSlices(
  inputs: ReadonlyArray<CompositionSliceInput>
): CompositionSliceOutput[] {
  const sanitized = inputs.map((item) => ({
    ...item,
    value: Math.max(0, Math.round(item.value)),
    count: Math.max(0, Math.round(item.count)),
  }));

  const totalValue = sanitized.reduce((sum, item) => sum + item.value, 0);
  if (totalValue <= 0) {
    return sanitized.map((item) => ({
      ...item,
      percentage: 0,
    }));
  }

  // Hitung dalam basis 0.1% (permil = 1000) memakai largest-remainder agar jumlah selalu 100.0%
  const rawTenths = sanitized.map((item, idx) => {
    const exact = (item.value / totalValue) * 1000;
    const base = Math.floor(exact);
    return { idx, base, frac: exact - base };
  });

  let remainder = 1000 - rawTenths.reduce((sum, r) => sum + r.base, 0);
  if (remainder > 0) {
    const sorted = [...rawTenths].sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < sorted.length && remainder > 0; i += 1) {
      const target = sorted[i];
      if (target && sanitized[target.idx]!.value > 0) {
        target.base += 1;
        remainder -= 1;
      }
    }
  }

  return sanitized.map((item, idx) => ({
    ...item,
    percentage: Number(((rawTenths[idx]?.base ?? 0) / 10).toFixed(1)),
  }));
}
