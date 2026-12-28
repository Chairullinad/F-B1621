"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  computeFinancialStatements,
  formatBookkeepingDescription,
  isEditableManualJournal,
  mapBookkeepingEntryToAccounting,
  type BookkeepingDirection,
  type BookkeepingMethod,
  type ComputedFinancialStatementsOutput,
} from "@/lib/bookkeeping";
import { evaluateMarginVsTolerance } from "@/lib/central-warehouse";
import {
  getWibPeriodBounds,
  normalizeFinancialPeriod,
  parseWibDateRange,
  toWibDateString,
  type FinancialPeriodKey,
} from "@/lib/datetime";
import { formatRupiah } from "@/lib/money";
import {
  resolveScopedReportOutletScope,
  resolveWritableOutletId,
} from "@/lib/outlets";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AccountingJournalRow } from "@/lib/types/database";
import { requireStaffRole, type ActionResult } from "./auth";
import { syncHistoricalShiftCashJournalsInternal } from "./cashier-shift";

function makeJournalNo(prefix = "JV", entryDateYmd?: string): string {
  const ymd = (entryDateYmd ?? toWibDateString()).slice(2, 10).replace(/-/g, "");
  const rnd = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ymd}-${rnd}`;
}

export interface FinancialToleranceItemView {
  id: string;
  name: string;
  category: string;
  unit: string;
  purchaseCost: number;
  sellingPrice: number;
  lossTolerancePercent: number;
  minProfitThreshold: number;
  actualMarkupPercent: number;
  status: "profit" | "loss" | "unset";
}

export interface FinancialReportData {
  periodLabel: string;
  activePeriod: FinancialPeriodKey;
  activeStartDate: string | null;
  activeEndDate: string | null;
  isCustomRange: boolean;
  scopeLabel: string;
  selectedOutletId: string;
  isHoldingMode: boolean;
  outlets: Array<{ id: string; name: string }>;
  kpi: ComputedFinancialStatementsOutput["kpi"];
  journals: AccountingJournalRow[];
  incomeStatement: ComputedFinancialStatementsOutput["incomeStatement"];
  balanceSheet: ComputedFinancialStatementsOutput["balanceSheet"];
  cashFlow: ComputedFinancialStatementsOutput["cashFlow"];
  taxSummary: ComputedFinancialStatementsOutput["taxSummary"];
  toleranceAnalysis: {
    rows: FinancialToleranceItemView[];
    profitCount: number;
    lossCount: number;
  };
}

export async function getFinancialReportData(params?: {
  outletId?: string;
  period?: string;
  startDate?: string;
  endDate?: string;
}): Promise<FinancialReportData> {
  const staff = await requireStaffRole(["owner"], "keuangan");
  const admin = createSupabaseAdminClient();

  const activePeriod = normalizeFinancialPeriod(params?.period);
  const customRange = parseWibDateRange(params?.startDate, params?.endDate);
  const periodBounds = customRange
    ? {
      period: activePeriod,
      label: customRange.label,
      startIso: customRange.startIso,
      endIso: customRange.endIso,
      startDateWib: customRange.startDateWib,
      endDateWib: customRange.endDateWib,
    }
    : getWibPeriodBounds(activePeriod);

  const isOwner = staff.role === "owner";
  const outletsBaseQuery = admin
    .from("outlets")
    .select("id, name")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  const outletsRes = isOwner
    ? await outletsBaseQuery
    : await outletsBaseQuery.eq("id", staff.outletId);

  const rawOutlets = (outletsRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const outletNameMap = new Map(rawOutlets.map((o) => [o.id, o.name]));

  const { isHoldingMode, selectedOutletId, outlets } =
    resolveScopedReportOutletScope({
      role: staff.role,
      assignedOutletId: staff.outletId,
      selectedOutletId: staff.selectedOutletId,
      requestedOutletId: params?.outletId,
      outlets: rawOutlets,
    });

  const scopeLabel =
    selectedOutletId === "ALL"
      ? "Semua Outlet (Konsolidasi)"
      : outletNameMap.get(selectedOutletId) ?? "Outlet Aktif";

  // Pastikan seluruh pemasukan & pengeluaran shift lama sudah tersinkron idempoten ke jurnal akuntansi
  try {
    await syncHistoricalShiftCashJournalsInternal({
      admin,
      outletId: selectedOutletId === "ALL" ? null : selectedOutletId,
      actorUserId: staff.userId,
    });
  } catch {
    // Jangan gagalkan render Laporan Keuangan jika sinkronisasi backfill menemui kendala sementara
  }

  let journalsQuery = admin
    .from("accounting_journals")
    .select("*")
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(10000);
  if (selectedOutletId !== "ALL") {
    journalsQuery = journalsQuery.eq("outlet_id", selectedOutletId);
  }
  if (periodBounds.endDateWib) {
    journalsQuery = journalsQuery.lte("entry_date", periodBounds.endDateWib);
  }

  let ordersQuery = admin
    .from("orders")
    .select(
      "id, source, order_type, status, total, cogs_amount, tax_amount, is_entertain, paid_at, created_at"
    )
    .in("status", ["paid", "ready", "served"])
    .is("deleted_at", null);
  if (selectedOutletId !== "ALL") {
    ordersQuery = ordersQuery.eq("outlet_id", selectedOutletId);
  }

  let refundsQuery = admin
    .from("refunds")
    .select("amount, created_at, orders!inner(outlet_id, deleted_at)")
    .is("orders.deleted_at", null);
  if (selectedOutletId !== "ALL") {
    refundsQuery = refundsQuery.eq("orders.outlet_id", selectedOutletId);
  }
  if (periodBounds.endIso) {
    refundsQuery = refundsQuery.lte("created_at", periodBounds.endIso);
  }

  let ingredientsQuery = admin
    .from("ingredients")
    .select(
      "id, name, category, unit, current_stock, unit_cost, selling_price, loss_tolerance_percent"
    )
    .is("deleted_at", null);
  if (selectedOutletId !== "ALL") {
    ingredientsQuery = ingredientsQuery.eq("outlet_id", selectedOutletId);
  }

  let suppliersQuery = admin
    .from("suppliers")
    .select("payable_balance")
    .is("deleted_at", null);
  if (selectedOutletId !== "ALL") {
    suppliersQuery = suppliersQuery.eq("outlet_id", selectedOutletId);
  }

  let posQuery = admin
    .from("purchase_orders")
    .select("id, total_amount, paid_amount, status, ppn_amount, paid_at, received_at, created_at");
  if (selectedOutletId !== "ALL") {
    posQuery = posQuery.eq("outlet_id", selectedOutletId);
  }

  let wasteQuery = admin.from("waste_logs").select("cost_amount");
  if (selectedOutletId !== "ALL") {
    wasteQuery = wasteQuery.eq("outlet_id", selectedOutletId);
  }
  if (periodBounds.startDateWib && periodBounds.endDateWib) {
    wasteQuery = wasteQuery
      .gte("waste_date", periodBounds.startDateWib)
      .lte("waste_date", periodBounds.endDateWib);
  }

  const [
    journalsRes,
    ordersRes,
    refundsRes,
    ingredientsRes,
    suppliersRes,
    posRes,
    wasteRes,
    centralIngredientsRes,
    centralSuppliersRes,
    centralPosRes,
    outletMappingsRes,
  ] = await Promise.all([
    journalsQuery,
    ordersQuery,
    refundsQuery,
    ingredientsQuery,
    suppliersQuery,
    posQuery,
    wasteQuery,
    admin
      .from("central_ingredients")
      .select(
        "id, name, category, unit, current_stock, unit_cost, selling_price, loss_tolerance_percent"
      )
      .is("deleted_at", null),
    selectedOutletId === "ALL"
      ? admin
        .from("central_suppliers")
        .select("payable_balance")
        .is("deleted_at", null)
      : Promise.resolve({ data: [], error: null }),
    selectedOutletId === "ALL"
      ? admin
        .from("central_purchase_orders")
        .select(
          "id, total_amount, paid_amount, status, ppn_amount, paid_at, received_at, created_at"
        )
      : Promise.resolve({ data: [], error: null }),
    selectedOutletId !== "ALL"
      ? admin
        .from("central_outlet_item_mappings")
        .select("central_ingredient_id")
        .eq("outlet_id", selectedOutletId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  // Fallback jika kolom ppn_amount belum tersedia pada DB lama
  const fallbackPosRes = posRes.error
    ? await (() => {
        let q = admin
          .from("purchase_orders")
          .select("id, total_amount, paid_amount, status, paid_at, received_at, created_at");
        if (selectedOutletId !== "ALL") q = q.eq("outlet_id", selectedOutletId);
        return q;
      })()
    : posRes;

  const fallbackCentralPosRes =
    selectedOutletId === "ALL" && centralPosRes.error
      ? await admin
          .from("central_purchase_orders")
          .select("id, total_amount, paid_amount, status, paid_at, received_at, created_at")
      : centralPosRes;

  const allJournalsUpToEnd = ((journalsRes.data ?? []) as AccountingJournalRow[]).map(
    (j) => ({
      ...j,
      amount: Number(j.amount),
    })
  );
  const journals =
    periodBounds.startDateWib && periodBounds.endDateWib
      ? allJournalsUpToEnd.filter(
          (j) =>
            j.entry_date >= periodBounds.startDateWib! &&
            j.entry_date <= periodBounds.endDateWib!
        )
      : allJournalsUpToEnd;

  const allPaidOrdersUpToEnd = ((ordersRes.data ?? []) as Array<{
    id: string;
    source: string;
    order_type: string;
    status: string;
    total: number;
    cogs_amount: number | null;
    tax_amount: number | null;
    is_entertain?: boolean;
    paid_at?: string | null;
    created_at: string;
  }>).filter((o) => {
    const effectiveIso = o.paid_at || o.created_at;
    return !periodBounds.endIso || effectiveIso <= periodBounds.endIso;
  });
  const paidOrders =
    periodBounds.startIso && periodBounds.endIso
      ? allPaidOrdersUpToEnd.filter((o) => {
          const effectiveIso = o.paid_at || o.created_at;
          return (
            effectiveIso >= periodBounds.startIso! &&
            effectiveIso <= periodBounds.endIso!
          );
        })
      : allPaidOrdersUpToEnd;

  const allRefundsUpToEnd = (refundsRes.data ?? []) as Array<{
    amount: number;
    created_at: string;
  }>;
  const periodRefunds =
    periodBounds.startIso && periodBounds.endIso
      ? allRefundsUpToEnd.filter(
          (r) =>
            r.created_at >= periodBounds.startIso! &&
            r.created_at <= periodBounds.endIso!
        )
      : allRefundsUpToEnd;

  let resolvedIngredientsRows = (ingredientsRes.data ?? []) as Array<
    Record<string, unknown>
  >;
  if (ingredientsRes.error) {
    let fbIng = admin
      .from("ingredients")
      .select("id, name, category, unit, current_stock, unit_cost")
      .is("deleted_at", null);
    if (selectedOutletId !== "ALL") {
      fbIng = fbIng.eq("outlet_id", selectedOutletId);
    }
    const { data: fbRows } = await fbIng;
    resolvedIngredientsRows = (fbRows ?? []) as Array<Record<string, unknown>>;
  }

  const mappedCentralIds = new Set(
    (outletMappingsRes.error ? [] : (outletMappingsRes.data ?? [])).map((m) =>
      String(m.central_ingredient_id)
    )
  );
  const allCentralRows = centralIngredientsRes.error
    ? []
    : ((centralIngredientsRes.data ?? []) as Array<Record<string, unknown>>);
  const scopedCentralRows =
    selectedOutletId === "ALL"
      ? allCentralRows
      : allCentralRows.filter((r) => mappedCentralIds.has(String(r.id)));

  const valuationIngredients =
    selectedOutletId === "ALL"
      ? [...resolvedIngredientsRows, ...scopedCentralRows]
      : resolvedIngredientsRows;

  const toleranceSourceRows =
    selectedOutletId === "ALL"
      ? scopedCentralRows.length > 0
        ? scopedCentralRows
        : resolvedIngredientsRows
      : resolvedIngredientsRows.some(
        (r) => Number(r.loss_tolerance_percent ?? 0) > 0 || Number(r.selling_price ?? 0) > 0
      )
        ? resolvedIngredientsRows
        : scopedCentralRows;

  const toleranceRows: FinancialToleranceItemView[] = toleranceSourceRows
    .map((row) => {
      const purchaseCost = Math.round(Number(row.unit_cost ?? 0));
      const sellingPrice = Math.round(Number(row.selling_price ?? 0));
      const lossTolerancePercent = Number(row.loss_tolerance_percent ?? 0);
      const evalRes = evaluateMarginVsTolerance({
        purchaseCost,
        sellingPrice,
        lossTolerancePercent,
      });
      return {
        id: String(row.id ?? row.name ?? Math.random()),
        name: String(row.name ?? "Barang"),
        category: String(row.category ?? "Umum"),
        unit: String(row.unit ?? "pcs"),
        ...evalRes,
      };
    })
    .filter((r) => r.sellingPrice > 0 || r.lossTolerancePercent > 0);

  const profitCount = toleranceRows.filter((r) => r.status === "profit").length;
  const lossCount = toleranceRows.filter((r) => r.status === "loss").length;

  const allPoRows = [
    ...((fallbackPosRes.data ?? []) as Array<Record<string, unknown>>),
    ...(fallbackCentralPosRes.error
      ? []
      : ((fallbackCentralPosRes.data ?? []) as Array<Record<string, unknown>>)),
  ];

  const isInActivePeriodIso = (isoStr?: string | null): boolean => {
    if (!isoStr) return !periodBounds.startIso;
    if (!periodBounds.startIso || !periodBounds.endIso) return true;
    return isoStr >= periodBounds.startIso && isoStr <= periodBounds.endIso;
  };
  const isUpToEndIso = (isoStr?: string | null): boolean => {
    if (!isoStr) return !periodBounds.endIso;
    if (!periodBounds.endIso) return true;
    return isoStr <= periodBounds.endIso;
  };

  // Hitung PPN Masukan dari PO berstatus diterima/lunas/selesai di periode aktif
  const receivedStatuses = new Set(["diterima", "lunas", "selesai"]);
  const poPpnInputAmount = allPoRows
    .filter((p) => {
      if (!receivedStatuses.has(String(p.status ?? ""))) return false;
      const effectiveDate =
        (p.received_at as string | null) ?? (p.created_at as string | null);
      return isInActivePeriodIso(effectiveDate);
    })
    .reduce((s, p) => s + Math.max(0, Math.round(Number(p.ppn_amount ?? 0))), 0);

  // Hindari pencatatan ganda dengan jurnal pelunasan po_paid / central_po_paid
  const periodPaidPoJournalIds = new Set(
    journals
      .filter(
        (j) =>
          (j.source_type === "po_paid" || j.source_type === "central_po_paid") &&
          Boolean(j.reference_id)
      )
      .map((j) => String(j.reference_id))
  );
  const directPaidPosInPeriod = allPoRows
    .filter((p) => {
      const paidAmt = Number(p.paid_amount ?? 0);
      if (paidAmt <= 0) return false;
      if (periodPaidPoJournalIds.has(String(p.id))) return false;
      const settledDate =
        (p.paid_at as string | null) ??
        (p.received_at as string | null) ??
        (p.created_at as string | null);
      return isInActivePeriodIso(settledDate);
    })
    .map((p) => ({ paid_amount: Number(p.paid_amount ?? 0) }));

  const upToEndPaidPoJournalIds = new Set(
    allJournalsUpToEnd
      .filter(
        (j) =>
          (j.source_type === "po_paid" || j.source_type === "central_po_paid") &&
          Boolean(j.reference_id)
      )
      .map((j) => String(j.reference_id))
  );
  const directPaidPosUpToEndTotal = allPoRows
    .filter((p) => {
      const paidAmt = Number(p.paid_amount ?? 0);
      if (paidAmt <= 0) return false;
      if (upToEndPaidPoJournalIds.has(String(p.id))) return false;
      const settledDate =
        (p.paid_at as string | null) ??
        (p.received_at as string | null) ??
        (p.created_at as string | null);
      return isUpToEndIso(settledDate);
    })
    .reduce((s, p) => s + Number(p.paid_amount ?? 0), 0);

  const paidOrdersUpToEndTotal = allPaidOrdersUpToEnd
    .filter((o) => !Boolean(o.is_entertain))
    .reduce((s, o) => s + Number(o.total ?? 0), 0);
  const refundsUpToEndTotal = allRefundsUpToEnd.reduce(
    (s, r) => s + Number(r.amount ?? 0),
    0
  );

  const statements = computeFinancialStatements({
    journals,
    paidOrders: paidOrders.map((o) => ({
      source: o.source,
      order_type: o.order_type,
      total: Number(o.total ?? 0),
      tax_amount: o.tax_amount !== null ? Number(o.tax_amount) : 0,
      is_entertain: Boolean(o.is_entertain),
    })),
    refundAmount: periodRefunds.reduce(
      (s, r) => s + Number(r.amount ?? 0),
      0
    ),
    ingredients: valuationIngredients.map((i) => ({
      current_stock: Number(i.current_stock ?? 0),
      unit_cost: Number(i.unit_cost ?? 0),
    })),
    suppliers: [
      ...(suppliersRes.data ?? []),
      ...(centralSuppliersRes.error ? [] : (centralSuppliersRes.data ?? [])),
    ].map((sup) => ({
      payable_balance: Number(sup.payable_balance ?? 0),
    })),
    purchaseOrders: directPaidPosInPeriod,
    wasteLogs: (wasteRes.data ?? []).map((w) => ({
      cost_amount: Number(w.cost_amount ?? 0),
    })),
    periodLabel: periodBounds.label,
    poPpnInputAmount,
    cumulativeBalanceSheet: {
      journalsUpToEnd: allJournalsUpToEnd,
      paidOrdersUpToEndTotal,
      refundsUpToEndTotal,
      poPaidUpToEndTotal: directPaidPosUpToEndTotal,
    },
  });

  return {
    periodLabel: periodBounds.label,
    activePeriod,
    activeStartDate: periodBounds.startDateWib ?? null,
    activeEndDate: periodBounds.endDateWib ?? null,
    isCustomRange: Boolean(customRange),
    kpi: statements.kpi,
    journals,
    incomeStatement: statements.incomeStatement,
    balanceSheet: statements.balanceSheet,
    cashFlow: statements.cashFlow,
    taxSummary: statements.taxSummary,
    scopeLabel,
    selectedOutletId,
    isHoldingMode,
    outlets,
    toleranceAnalysis: {
      rows: toleranceRows,
      profitCount,
      lossCount,
    },
  };
}

const createManualJournalSchema = z.object({
  outletId: z.string().uuid("Outlet tujuan tidak valid.").optional(),
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
    .optional(),
  direction: z.enum(["income", "expense", "capital"]).optional(),
  method: z.enum(["cash", "transfer"]).optional(),
  categoryLabel: z.string().trim().min(2).max(60).optional(),
  category: z
    .enum([
      "other_income",
      "expense_salary",
      "expense_rent",
      "expense_utility",
      "expense_other",
      "asset_purchase",
      "owner_capital",
    ])
    .optional(),
  description: z.string().trim().min(2, "Keterangan minimal 2 karakter.").max(160),
  amount: z.number().int().positive("Nominal harus lebih dari Rp 0."),
});

const updateManualJournalSchema = z.object({
  id: z.string().uuid("ID jurnal tidak valid."),
  entryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD."),
  direction: z.enum(["income", "expense", "capital"]),
  method: z.enum(["cash", "transfer"]),
  categoryLabel: z.string().trim().min(2).max(60),
  description: z.string().trim().min(2, "Keterangan minimal 2 karakter.").max(160),
  amount: z.number().int().positive("Nominal harus lebih dari Rp 0."),
});

const deleteManualJournalSchema = z.object({
  id: z.string().uuid("ID jurnal tidak valid."),
});

const LEGACY_CATEGORY_TO_SPEC: Record<
  NonNullable<z.infer<typeof createManualJournalSchema>["category"]>,
  { direction: BookkeepingDirection; categoryLabel: string }
> = {
  other_income: { direction: "income", categoryLabel: "Reservasi / Event" },
  expense_salary: { direction: "expense", categoryLabel: "Gaji Staff" },
  expense_rent: { direction: "expense", categoryLabel: "Sewa Tempat" },
  expense_utility: { direction: "expense", categoryLabel: "Listrik, Air & Gas" },
  expense_other: { direction: "expense", categoryLabel: "Operasional Lainnya" },
  asset_purchase: { direction: "expense", categoryLabel: "Pembelian Aset" },
  owner_capital: { direction: "capital", categoryLabel: "Setoran Modal Pemilik" },
};

async function getRequestAuditMeta(): Promise<{ ip: string; device: string }> {
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "owner-browser";
  return { ip, device };
}

export async function createManualAccountingEntryAction(
  input: z.infer<typeof createManualJournalSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner"], "keuangan");
  const parsed = createManualJournalSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data jurnal tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const targetOutletId = resolveWritableOutletId({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
    requestedOutletId: parsed.data.outletId,
  });

  if (!targetOutletId) {
    return {
      ok: false,
      message: "Anda tidak memiliki izin mencatat jurnal untuk outlet lain.",
    };
  }

  const { data: outletExists } = await admin
    .from("outlets")
    .select("id")
    .eq("id", targetOutletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!outletExists) {
    return {
      ok: false,
      message: "Pilih outlet tujuan yang valid sebelum menyimpan jurnal.",
    };
  }

  const legacySpec = parsed.data.category
    ? LEGACY_CATEGORY_TO_SPEC[parsed.data.category]
    : null;
  const direction: BookkeepingDirection =
    parsed.data.direction ?? legacySpec?.direction ?? "expense";
  const method: BookkeepingMethod = parsed.data.method ?? "transfer";
  const categoryLabel =
    parsed.data.categoryLabel?.trim() ||
    legacySpec?.categoryLabel ||
    "Operasional Lainnya";
  const entryDate = parsed.data.entryDate ?? toWibDateString();

  const mapping = mapBookkeepingEntryToAccounting({
    direction,
    method,
    category: categoryLabel,
  });
  const journalNo = makeJournalNo("JV", entryDate);
  const formattedDesc = formatBookkeepingDescription({
    direction,
    method,
    category: categoryLabel,
    description: parsed.data.description,
  });

  const { ip, device } = await getRequestAuditMeta();
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Catat Jurnal Manual (${direction}, ${categoryLabel}, ${entryDate}): ${parsed.data.description} (${formatRupiah(parsed.data.amount)})`,
  });

  const { error } = await admin.from("accounting_journals").insert({
    outlet_id: targetOutletId,
    journal_no: journalNo,
    entry_date: entryDate,
    description: formattedDesc,
    debit_account: mapping.debitAccount,
    credit_account: mapping.creditAccount,
    amount: parsed.data.amount,
    source_type: mapping.sourceType,
    reference_id: "MANUAL-BOOKKEEPING",
    created_by: staff.userId,
  });

  if (error) {
    return {
      ok: false,
      message: `Gagal menyimpan pembukuan: ${error.message}`,
    };
  }

  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  revalidatePath("/closing-shift", "layout");
  return {
    ok: true,
    message: `Pembukuan ${journalNo} (${mapping.debitAccount} / ${mapping.creditAccount} ${formatRupiah(parsed.data.amount)}) berhasil dicatat.`,
  };
}

export async function updateManualAccountingEntryAction(
  input: z.infer<typeof updateManualJournalSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner"], "keuangan");
  const parsed = updateManualJournalSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data pembaruan jurnal tidak valid.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("accounting_journals")
    .select("id, outlet_id, journal_no, source_type, amount")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Entri pembukuan tidak ditemukan." };
  }
  if (
    !isEditableManualJournal({
      journal_no: String(existing.journal_no),
      source_type: existing.source_type as AccountingJournalRow["source_type"],
    })
  ) {
    return {
      ok: false,
      message:
        "Jurnal otomatis dari transaksi POS/Gudang tidak boleh diubah manual.",
    };
  }

  const mapping = mapBookkeepingEntryToAccounting({
    direction: parsed.data.direction,
    method: parsed.data.method,
    category: parsed.data.categoryLabel,
  });
  const formattedDesc = formatBookkeepingDescription({
    direction: parsed.data.direction,
    method: parsed.data.method,
    category: parsed.data.categoryLabel,
    description: parsed.data.description,
  });

  const { ip, device } = await getRequestAuditMeta();
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Edit Jurnal ${String(existing.journal_no)} (${parsed.data.categoryLabel}, ${parsed.data.entryDate}): ${parsed.data.description} -> ${formatRupiah(parsed.data.amount)}`,
  });

  const { error } = await admin
    .from("accounting_journals")
    .update({
      entry_date: parsed.data.entryDate,
      description: formattedDesc,
      debit_account: mapping.debitAccount,
      credit_account: mapping.creditAccount,
      amount: parsed.data.amount,
      source_type: mapping.sourceType,
    })
    .eq("id", parsed.data.id);

  if (error) {
    return {
      ok: false,
      message: `Gagal memperbarui entri pembukuan: ${error.message}`,
    };
  }

  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  revalidatePath("/closing-shift", "layout");
  return {
    ok: true,
    message: `Entri ${String(existing.journal_no)} berhasil diperbarui.`,
  };
}

export async function deleteManualAccountingEntryAction(
  input: z.infer<typeof deleteManualJournalSchema>
): Promise<ActionResult> {
  const staff = await requireStaffRole(["owner"], "keuangan");
  const parsed = deleteManualJournalSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "ID entri jurnal tidak valid." };
  }

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("accounting_journals")
    .select("id, outlet_id, journal_no, source_type, amount")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Entri pembukuan tidak ditemukan." };
  }
  if (
    !isEditableManualJournal({
      journal_no: String(existing.journal_no),
      source_type: existing.source_type as AccountingJournalRow["source_type"],
    })
  ) {
    return {
      ok: false,
      message:
        "Jurnal otomatis dari transaksi POS/Gudang tidak boleh dihapus manual.",
    };
  }

  const { ip, device } = await getRequestAuditMeta();
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: `Hapus Jurnal ${String(existing.journal_no)} (${formatRupiah(Number(existing.amount ?? 0))})`,
  });

  const { error } = await admin
    .from("accounting_journals")
    .delete()
    .eq("id", parsed.data.id);

  if (error) {
    return {
      ok: false,
      message: `Gagal menghapus entri pembukuan: ${error.message}`,
    };
  }

  revalidatePath("/dashboard/keuangan");
  revalidatePath("/dashboard");
  revalidatePath("/closing-shift", "layout");
  return {
    ok: true,
    message: `Entri ${String(existing.journal_no)} berhasil dihapus.`,
  };
}

