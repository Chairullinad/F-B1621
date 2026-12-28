import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { DEFAULT_SHIFT_CLOSING_NOTES } from "@/lib/shift-closing";
import {
  getShiftClosingWorkspaceData,
  saveShiftDraftAction,
} from "@/server/cashier-shift";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

const adjustmentItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  itemName: z.string().trim().min(1).max(120),
  qtyLabel: z.string().trim().min(1).max(60),
  amount: z.number().int().min(1).max(100_000_000),
});

const expenseItemSchema = adjustmentItemSchema.extend({
  category: z.string().trim().min(1).max(80),
});

const saveHandoverSchema = z.object({
  shiftInCashierName: z.string().trim().max(100).default(""),
  shiftOutCashierName: z.string().trim().max(100).default(""),
  shiftStartIso: z.string().datetime({ offset: true }).nullable().optional(),
  shiftEndIso: z.string().datetime({ offset: true }).nullable().optional(),
  openingCash: z.number().int().min(0).max(500_000_000).default(0),
  actualClosingCash: z.number().int().min(0).max(500_000_000).nullable().optional(),
  closingNotes: z.string().trim().max(500).default(DEFAULT_SHIFT_CLOSING_NOTES),
  incomes: z.array(adjustmentItemSchema).max(100).default([]),
  expenses: z.array(expenseItemSchema).max(100).default([]),
  markShiftOpen: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async () => {
      const workspace = await getShiftClosingWorkspaceData();
      return NextResponse.json({
        ok: true,
        outlet: workspace.outlet,
        staffNames: workspace.staffNames,
        activeDraft: workspace.activeDraft,
        draftTableReady: workspace.draftTableReady,
        currentMetrics: workspace.currentMetrics,
        expenseCategories: workspace.expenseCategories,
      });
    }
  );
}

export async function PUT(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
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

      const parsed = saveHandoverSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data operan kasir tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await saveShiftDraftAction({
        shiftInCashierName: parsed.data.shiftInCashierName,
        shiftOutCashierName: parsed.data.shiftOutCashierName,
        shiftStartIso: parsed.data.shiftStartIso ?? null,
        shiftEndIso: parsed.data.shiftEndIso ?? null,
        openingCash: parsed.data.openingCash,
        actualClosingCash: parsed.data.actualClosingCash ?? null,
        closingNotes: parsed.data.closingNotes,
        incomes: parsed.data.incomes,
        expenses: parsed.data.expenses,
        markShiftOpen: parsed.data.markShiftOpen,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
