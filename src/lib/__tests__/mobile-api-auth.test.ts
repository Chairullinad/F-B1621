import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildMobileModulePermissions } from "../mobile-permissions.ts";

describe("src/lib/mobile-permissions.ts", () => {
  it("memberikan akses penuh modul mobile untuk role owner", () => {
    const perms = buildMobileModulePermissions({
      role: "owner",
      customPermissions: null,
    });
    assert.deepEqual(perms, {
      canDashboardSummary: true,
      canPos: true,
      canHandover: true,
      canOpname: true,
      canOpnameApprove: true,
      canWaste: true,
      canClosing: true,
      canAttendance: true,
      canManageAttendanceLocations: true,
    });
  });

  it("mengizinkan kasir mengakses POS, Operan, Closing, dan ringkasan tanpa opname/approve", () => {
    const perms = buildMobileModulePermissions({
      role: "cashier",
      customPermissions: null,
    });
    assert.deepEqual(perms, {
      canDashboardSummary: true,
      canPos: true,
      canHandover: true,
      canOpname: false,
      canOpnameApprove: false,
      canWaste: false,
      canClosing: true,
      canAttendance: true,
      canManageAttendanceLocations: false,
    });
  });

  it("mengizinkan warehouse mengakses opname & waste tanpa auto-approve maupun POS", () => {
    const perms = buildMobileModulePermissions({
      role: "warehouse",
      customPermissions: null,
    });
    assert.deepEqual(perms, {
      canDashboardSummary: false,
      canPos: false,
      canHandover: false,
      canOpname: true,
      canOpnameApprove: false,
      canWaste: true,
      canClosing: false,
      canAttendance: true,
      canManageAttendanceLocations: false,
    });
  });

  it("menghormati customPermissions tambahan untuk kasir atau staf dapur", () => {
    const cashierWithOpname = buildMobileModulePermissions({
      role: "cashier",
      customPermissions: { opname_waste: true },
    });
    assert.equal(cashierWithOpname.canOpname, true);
    assert.equal(cashierWithOpname.canWaste, true);
    assert.equal(cashierWithOpname.canOpnameApprove, false);

    const kitchenOnly = buildMobileModulePermissions({
      role: "kitchen",
      customPermissions: null,
    });
    assert.equal(kitchenOnly.canPos, false);
    assert.equal(kitchenOnly.canClosing, false);
    assert.equal(kitchenOnly.canAttendance, true);
    assert.equal(kitchenOnly.canManageAttendanceLocations, false);
  });
});
