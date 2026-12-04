"use client";

import { StaffRouteErrorCard } from "@/components/shared/staff-route-error-card";

export default function DashboardTransaksiError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <StaffRouteErrorCard
      error={error}
      reset={reset}
      scopeLabel="dashboard-transaksi"
      title="Gagal memuat data Riwayat Transaksi untuk rentang ini"
      description="Server mengalami gangguan sementara atau koneksi database sibuk saat menarik daftar transaksi pada rentang tanggal yang dipilih. Anda dapat mencoba lagi, memuat ulang halaman penuh, atau kembali ke periode Hari Ini (WIB)."
      fallbackHref="/dashboard/transaksi?period=today"
      fallbackLabel="Buka Hari Ini (WIB)"
    />
  );
}
