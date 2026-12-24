import { redirect } from "next/navigation";
import { OperationalTabsShell } from "@/components/cashier/operational-tabs-shell";
import { requireStaffRole } from "@/server/auth";
import { getCashierWorkspaceData } from "@/server/cashier";

export const dynamic = "force-dynamic";

export default async function KasirPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; orderId?: string }>;
}) {
  const { tab, orderId } = await searchParams;
  if (tab === "shift") {
    redirect("/closing-shift");
  }
  if (tab === "kitchen" || tab === "dapur") {
    redirect("/dapur");
  }
  if (tab === "antar") {
    redirect("/antar");
  }

  await requireStaffRole(["owner", "cashier"], "kasir");

  const initialCashierTab =
    tab === "history" || tab === "riwayat" ? "history" : "pending";

  const cashierData = await getCashierWorkspaceData();

  return (
    <OperationalTabsShell
      cashierData={cashierData}
      kitchenData={null}
      waiterData={null}
      initialTab="kasir"
      initialCashierTab={initialCashierTab}
      initialOrderId={orderId ?? null}
    />
  );
}
