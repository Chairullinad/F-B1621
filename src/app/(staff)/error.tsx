"use client";

import { StaffRouteErrorCard } from "@/components/shared/staff-route-error-card";

export default function StaffRouteError({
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
      scopeLabel="staff-layout"
      title="Halaman sedang gagal dimuat sementara"
      description="Terjadi kendala saat mengambil data dari server atau ada pembaruan versi aplikasi yang sedang berjalan. Silakan coba lagi atau muat ulang penuh."
      fallbackHref="/dashboard"
      fallbackLabel="Kembali ke Dashboard"
    />
  );
}
