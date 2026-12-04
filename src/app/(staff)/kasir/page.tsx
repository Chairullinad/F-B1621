import { redirect } from "next/navigation";
import { OperationalTabsShell } from "@/components/cashier/operational-tabs-shell";
import { hasUserPermission } from "@/lib/auth";
import { requireStaffRole } from "@/server/auth";
import { getCashierWorkspaceData } from "@/server/cashier";
import {
  getKitchenWorkspaceData,
  getWaiterWorkspaceData,
} from "@/server/kitchen-waiter";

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

  const staff = await requireStaffRole(["owner", "cashier"], "kasir");

  const canAccessKitchen = hasUserPermission(
    staff.role,
    staff.customPermissions,
    "dapur"
  );
  const canAccessWaiter = hasUserPermission(
    staff.role,
    staff.customPermissions,
    "antar"
  );

  const initialTab =
    (tab === "kitchen" || tab === "dapur") && canAccessKitchen
      ? "kitchen"
      : tab === "antar" && canAccessWaiter
        ? "antar"
        : "kasir";

  const initialCashierTab =
    tab === "history" || tab === "riwayat" ? "history" : "pending";

  const [cashierData, kitchenData, waiterData] = await Promise.all([
    getCashierWorkspaceData(),
    canAccessKitchen ? getKitchenWorkspaceData() : Promise.resolve(null),
    canAccessWaiter ? getWaiterWorkspaceData() : Promise.resolve(null),
  ]);

  return (
    <OperationalTabsShell
      cashierData={cashierData}
      kitchenData={kitchenData}
      waiterData={waiterData}
      initialTab={initialTab}
      initialCashierTab={initialCashierTab}
      initialOrderId={orderId ?? null}
    />
  );
}
