import { NextResponse, type NextRequest } from "next/server";
import {
  buildMobileModulePermissions,
  loadActiveMobileOutlets,
  withMobileApiStaff,
} from "@/server/mobile-api-auth";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(request, undefined, async (staff) => {
    const outlets = await loadActiveMobileOutlets(staff);
    const activeOutlet =
      outlets.find((o) => o.id === staff.outletId) ?? outlets[0];

    return NextResponse.json({
      ok: true,
      user: {
        userId: staff.userId,
        email: staff.email,
        fullName: staff.fullName,
        role: staff.role,
        assignedOutletId: staff.outletId,
      },
      activeOutletId: activeOutlet?.id ?? staff.outletId,
      activeOutletName: activeOutlet?.name ?? "1621 GROUP",
      activeOutletLogoUrl: activeOutlet?.logoUrl ?? null,
      outlets,
      permissions: buildMobileModulePermissions(staff),
    });
  });
}
