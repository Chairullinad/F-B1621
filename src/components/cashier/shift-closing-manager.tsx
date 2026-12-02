"use client";

import { ClosingShiftWorkspace } from "@/components/closing-shift/closing-shift-workspace";
import type { ShiftClosingWorkspaceData } from "@/server/cashier-shift";

export function ShiftClosingManager({
  initialData,
}: {
  initialData: ShiftClosingWorkspaceData;
}) {
  return <ClosingShiftWorkspace initialData={initialData} activeView="all" />;
}
