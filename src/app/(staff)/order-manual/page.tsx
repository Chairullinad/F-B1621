import { ManualOrderPos } from "@/components/cashier/manual-order-pos";
import { getManualOrderWorkspaceData } from "@/server/manual-order-and-transactions";

export const dynamic = "force-dynamic";

export default async function OrderManualPage({
  searchParams,
}: {
  searchParams: Promise<{ openBillId?: string }>;
}) {
  const sp = await searchParams;
  const data = await getManualOrderWorkspaceData(sp.openBillId);

  return <ManualOrderPos initialData={data} />;
}
