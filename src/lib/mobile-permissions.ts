import { hasUserPermission } from "./auth.ts";
import type { UserCustomPermissions, UserRole } from "./types/database.ts";

export interface MobileModulePermissions {
  canDashboardSummary: boolean;
  canPos: boolean;
  canHandover: boolean;
  canOpname: boolean;
  canOpnameApprove: boolean;
  canWaste: boolean;
  canClosing: boolean;
  canAttendance: boolean;
  canManageAttendanceLocations: boolean;
}

export function buildMobileModulePermissions(staff: {
  role: UserRole;
  customPermissions: UserCustomPermissions | null;
}): MobileModulePermissions {
  const canPos =
    staff.role === "owner" ||
    staff.role === "cashier" ||
    hasUserPermission(staff.role, staff.customPermissions, "kasir") ||
    hasUserPermission(staff.role, staff.customPermissions, "order_manual");

  const canShift =
    staff.role === "owner" ||
    staff.role === "cashier" ||
    hasUserPermission(staff.role, staff.customPermissions, "kasir");

  const canOpnameWaste =
    staff.role === "owner" ||
    staff.role === "warehouse" ||
    hasUserPermission(staff.role, staff.customPermissions, "opname_waste");

  const canDashboardSummary =
    staff.role === "owner" ||
    staff.role === "cashier" ||
    hasUserPermission(staff.role, staff.customPermissions, "dashboard") ||
    hasUserPermission(staff.role, staff.customPermissions, "transaksi");

  const canAttendance = hasUserPermission(
    staff.role,
    staff.customPermissions,
    "absensi"
  );

  const canManageAttendanceLocations =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "absensi_lokasi");

  return {
    canDashboardSummary,
    canPos,
    canHandover: canShift,
    canOpname: canOpnameWaste,
    canOpnameApprove: staff.role === "owner",
    canWaste: canOpnameWaste,
    canClosing: canShift,
    canAttendance,
    canManageAttendanceLocations,
  };
}
