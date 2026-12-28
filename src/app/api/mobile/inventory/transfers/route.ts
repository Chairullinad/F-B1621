import { NextResponse, type NextRequest } from "next/server";
import { hasUserPermission } from "@/lib/auth";
import { respondTransferMobileSchema } from "@/lib/mobile-stock-api";
import { withMobileApiStaff } from "@/server/mobile-api-auth";
import {
  getWarehouseDistributionData,
  respondWarehouseTransferAction,
} from "@/server/warehouse-distribution";

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier"],
    },
    async (staff) => {
      const canManageTransfers =
        staff.role === "owner" ||
        hasUserPermission(staff.role, staff.customPermissions, "inventory_transfer");

      if (!canManageTransfers) {
        return NextResponse.json({
          ok: true,
          canManageTransfers: false,
          message:
            "Akun Anda belum memiliki izin Mutasi Kiriman Stok. Hubungi Owner bila diperlukan.",
          pendingTransfers: [],
          historyTransfers: [],
        });
      }

      const data = await getWarehouseDistributionData({
        scope: "outlet",
        mode: "transfer",
      });

      const pendingTransfers = data.incomingPendingTransfers.map((t) => ({
        id: t.id,
        transferNo: t.transfer_no,
        transferDate: t.transfer_date,
        sourceLabel: t.source_label,
        targetLabel: t.target_label,
        status: t.status,
        totalValue: t.total_value,
        notes: t.notes,
        rejectionReason: t.rejection_reason,
        createdAt: t.created_at,
        items: t.items.map((item) => ({
          id: item.id,
          itemName: item.item_name_snapshot,
          unit: item.unit,
          qty: item.qty,
          subtotal: item.subtotal,
        })),
      }));

      const historyTransfers = data.transfers
        .filter((t) => t.status !== "pending_receipt")
        .map((t) => ({
          id: t.id,
          transferNo: t.transfer_no,
          transferDate: t.transfer_date,
          sourceLabel: t.source_label,
          targetLabel: t.target_label,
          status: t.status,
          totalValue: t.total_value,
          notes: t.notes,
          rejectionReason: t.rejection_reason,
          createdAt: t.created_at,
          items: t.items.map((item) => ({
            id: item.id,
            itemName: item.item_name_snapshot,
            unit: item.unit,
            qty: item.qty,
            subtotal: item.subtotal,
          })),
        }));

      return NextResponse.json({
        ok: true,
        canManageTransfers: true,
        schemaReady: data.schemaReady,
        message: data.schemaMessage ?? "",
        pendingTransfers,
        historyTransfers,
      });
    }
  );
}

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "warehouse", "cashier"],
      requiredPermission: "inventory_transfer",
    },
    async () => {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const parsed = respondTransferMobileSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data konfirmasi mutasi tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await respondWarehouseTransferAction(parsed.data);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
