import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  buildMobileIncomeCategories,
  shiftHistoryRangeSchema,
} from "@/lib/mobile-shift-api";
import { summarizeShiftBookkeepingEntries } from "@/lib/shift-closing";
import {
  getShiftClosingHistoryByRangeAction,
  getShiftClosingPreviewAction,
  getShiftClosingWorkspaceData,
  saveShiftClosingReportAction,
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

const finalizeShiftClosingSchema = z.object({
  shiftInCashierName: z.string().trim().min(2, "Nama Kasir Shift In wajib diisi.").max(100),
  shiftOutCashierName: z.string().trim().min(2, "Nama Kasir Shift Out wajib diisi.").max(100),
  shiftStartIso: z.string().datetime({ offset: true }),
  shiftEndIso: z.string().datetime({ offset: true }),
  openingCash: z.number().int().min(0).max(500_000_000),
  actualClosingCash: z.number().int().min(0).max(500_000_000),
  closingNotes: z.string().trim().max(500).default(""),
  incomes: z.array(adjustmentItemSchema).max(100).default([]),
  expenses: z.array(expenseItemSchema).max(100).default([]),
});

export async function GET(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async () => {
      const startIso = request.nextUrl.searchParams.get("shiftStartIso");
      const endIso = request.nextUrl.searchParams.get("shiftEndIso");
      const historyStartDate = request.nextUrl.searchParams.get("historyStartDate");
      const historyEndDate = request.nextUrl.searchParams.get("historyEndDate");

      const workspace = await getShiftClosingWorkspaceData();
      let metrics = workspace.currentMetrics;
      let shiftBookkeepingEntries = workspace.shiftBookkeepingEntries;
      let recentReports = workspace.recentReports;
      let recentReportsRange = workspace.recentReportsRange;

      if (startIso && endIso) {
        const previewRes = await getShiftClosingPreviewAction({
          shiftStartIso: startIso,
          shiftEndIso: endIso,
        });
        if (previewRes.ok && previewRes.metrics) {
          metrics = previewRes.metrics;
          if (previewRes.shiftBookkeepingEntries) {
            shiftBookkeepingEntries = previewRes.shiftBookkeepingEntries;
          }
        }
      }

      if (historyStartDate && historyEndDate) {
        const parsedRange = shiftHistoryRangeSchema.safeParse({
          historyStartDate,
          historyEndDate,
        });
        if (parsedRange.success) {
          const histRes = await getShiftClosingHistoryByRangeAction({
            startDate: parsedRange.data.historyStartDate,
            endDate: parsedRange.data.historyEndDate,
          });
          if (histRes.ok && histRes.reports) {
            recentReports = histRes.reports;
            if (histRes.range) {
              recentReportsRange = histRes.range;
            }
          }
        }
      }

      const bkBreakdown = summarizeShiftBookkeepingEntries(shiftBookkeepingEntries);

      return NextResponse.json({
        ok: true,
        outlet: workspace.outlet,
        staffNames: workspace.staffNames,
        activeDraft: workspace.activeDraft,
        currentMetrics: metrics,
        recentReports,
        recentReportsRange,
        shiftBookkeepingEntries,
        bookkeepingEntries: workspace.bookkeepingEntries,
        totalBookkeepingCashIn: bkBreakdown.totalCashIncome,
        totalBookkeepingCashOut: bkBreakdown.totalCashExpense,
        expenseCategories: workspace.expenseCategories,
        incomeCategories: buildMobileIncomeCategories(),
      });
    }
  );
}

export async function POST(request: NextRequest) {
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

      const parsed = finalizeShiftClosingSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data tutupan shift tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await saveShiftClosingReportAction({
        shiftInCashierName: parsed.data.shiftInCashierName,
        shiftOutCashierName: parsed.data.shiftOutCashierName,
        shiftStartIso: parsed.data.shiftStartIso,
        shiftEndIso: parsed.data.shiftEndIso,
        openingCash: parsed.data.openingCash,
        actualClosingCash: parsed.data.actualClosingCash,
        closingNotes: parsed.data.closingNotes,
        incomes: parsed.data.incomes,
        expenses: parsed.data.expenses,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
