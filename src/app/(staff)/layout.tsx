import { StaffSidebarShell } from "@/components/staff/staff-sidebar-shell";
import { getNavItemsForRole } from "@/lib/auth";
import { logoutStaffAction, requireStaffRole } from "@/server/auth";
import {
  getCentralSidebarBadges,
  getStaffSidebarBadges,
  type StaffSidebarBadges,
} from "@/server/inventory";
import { listSidebarOutletsAction } from "@/server/outlets";

export default async function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const staff = await requireStaffRole();
  const allowedNavItems = getNavItemsForRole(staff.role);
  const badgeOutletId =
    staff.role === "owner" ? staff.selectedOutletId : staff.outletId;

  const emptyBadges: StaffSidebarBadges = {
    pending_orders: 0,
    pending_opnames: 0,
    pending_transfers: 0,
    incoming_warehouse_transfers: 0,
    pending_central_requests: 0,
    incoming_central_transfers: 0,
    central_pending_opnames: 0,
    central_low_stock: 0,
    low_stock: 0,
    lowStockItems: [],
  };

  const [badges, outletsData] = await Promise.all([
    badgeOutletId
      ? getStaffSidebarBadges(badgeOutletId).catch(() => emptyBadges)
      : getCentralSidebarBadges()
          .then((cb) => ({
            ...emptyBadges,
            pending_central_requests: cb.pending_central_requests,
            incoming_central_transfers: cb.incoming_central_transfers,
            central_pending_opnames: cb.central_pending_opnames,
            central_low_stock: cb.central_low_stock,
          }))
          .catch(() => emptyBadges),
    listSidebarOutletsAction().catch(() => ({
      outlets: [],
      activeOutletId: staff.selectedOutletId,
    })),
  ]);

  return (
    <StaffSidebarShell
      staff={{
        fullName: staff.fullName,
        role: staff.role,
        customPermissions: staff.customPermissions,
      }}
      navItems={allowedNavItems}
      badges={badges}
      outlets={outletsData.outlets}
      activeOutletId={outletsData.activeOutletId}
      logoutAction={logoutStaffAction}
    >
      {children}
    </StaffSidebarShell>
  );
}
