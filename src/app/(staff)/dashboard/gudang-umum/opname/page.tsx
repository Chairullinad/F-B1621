import { CentralOpnameManager } from "@/components/inventory/central-opname-manager";
import { requireStaffRole } from "@/server/auth";
import { getCentralOpnamesData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumOpnamePage() {
  const [staff, data] = await Promise.all([
    requireStaffRole(["owner", "warehouse"], "gudang_umum"),
    getCentralOpnamesData(),
  ]);

  return (
    <CentralOpnameManager
      initialData={data}
      canApprove={staff.role === "owner"}
    />
  );
}
