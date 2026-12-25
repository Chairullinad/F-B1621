import { roundRupiah } from "./money.ts";
import type {
  AccountingJournalRow,
  AccountingJournalSourceType,
} from "./types/database.ts";

export type BookkeepingDirection = "income" | "expense" | "capital";
export type BookkeepingMethod = "transfer" | "cash";

export const BOOKKEEPING_INCOME_CATEGORIES = [
  "Reservasi / Event",
  "Pendapatan Lain-Lain",
  "Pelunasan Piutang",
] as const;

export const BOOKKEEPING_CAPITAL_CATEGORIES = [
  "Setoran Modal Pemilik",
] as const;

export const BOOKKEEPING_DEFAULT_EXPENSE_CATEGORIES = [
  "Operasional Floor/Kasir",
  "Belanja Bahan",
  "Gaji Staff",
  "Sewa Tempat",
  "Listrik, Air & Gas",
  "Pembelian Aset",
  "Transportasi & Kurir",
  "Keamanan & Kebersihan",
  "Operasional Lainnya",
] as const;

const SYSTEM_GENERATED_JOURNAL_PREFIXES = [
  "JV-POS-",
  "JV-HPP-",
  "JV-ENT-",
  "JV-RFD-",
  "JV-OPN-",
  "JV-WST-",
  "JV-PO-",
  "JV-PAY-",
  "JV-TRF1-",
  "JV-TRF2-",
  "JV-STK-",
  "JV-SHF-",
] as const;

const MANUAL_EDITABLE_SOURCE_TYPES: ReadonlySet<AccountingJournalSourceType> =
  new Set([
    "other_income",
    "expense_salary",
    "expense_rent",
    "expense_utility",
    "expense_other",
    "asset_purchase",
    "owner_capital",
    "manual",
  ]);

export function isEditableManualJournal(
  journal: Pick<AccountingJournalRow, "journal_no" | "source_type">
): boolean {
  const no = String(journal.journal_no ?? "").toUpperCase();
  if (
    SYSTEM_GENERATED_JOURNAL_PREFIXES.some((prefix) => no.startsWith(prefix))
  ) {
    return false;
  }
  return MANUAL_EDITABLE_SOURCE_TYPES.has(journal.source_type);
}

export function resolveBookkeepingDirectionFromJournal(
  journal: Pick<AccountingJournalRow, "source_type">
): BookkeepingDirection {
  if (journal.source_type === "other_income") return "income";
  if (journal.source_type === "owner_capital") return "capital";
  return "expense";
}

export function resolveBookkeepingMethodFromJournal(
  journal: Pick<
    AccountingJournalRow,
    "debit_account" | "credit_account" | "source_type"
  >
): BookkeepingMethod {
  const dir = resolveBookkeepingDirectionFromJournal(journal);
  const cashSideAccount =
    dir === "expense" ? journal.credit_account : journal.debit_account;
  const lower = String(cashSideAccount ?? "").toLowerCase();
  if (lower.includes("tunai") || lower.includes("kas & bank")) {
    return "cash";
  }
  return "transfer";
}

export function mapBookkeepingEntryToAccounting(params: {
  direction: BookkeepingDirection;
  method: BookkeepingMethod;
  category: string;
}): {
  sourceType: AccountingJournalSourceType;
  debitAccount: string;
  creditAccount: string;
} {
  const cleanCategory = params.category.trim() || "Operasional Lainnya";
  const lower = cleanCategory.toLowerCase();
  const methodLabel =
    params.method === "cash" ? "Kas Tunai" : "Bank / Transfer";

  if (params.direction === "income") {
    return {
      sourceType: "other_income",
      debitAccount: methodLabel,
      creditAccount: "Pendapatan Lain-Lain",
    };
  }

  if (params.direction === "capital") {
    return {
      sourceType: "owner_capital",
      debitAccount: methodLabel,
      creditAccount: "Modal Pemilik",
    };
  }

  if (lower.includes("gaji")) {
    return {
      sourceType: "expense_salary",
      debitAccount: "Beban Gaji Karyawan",
      creditAccount: methodLabel,
    };
  }
  if (lower.includes("sewa")) {
    return {
      sourceType: "expense_rent",
      debitAccount: "Beban Sewa Tempat",
      creditAccount: methodLabel,
    };
  }
  if (
    lower.includes("listrik") ||
    lower.includes("air") ||
    lower.includes("gas") ||
    lower.includes("utilitas")
  ) {
    return {
      sourceType: "expense_utility",
      debitAccount: "Beban Listrik, Air & Gas",
      creditAccount: methodLabel,
    };
  }
  if (lower.includes("aset") || lower.includes("peralatan")) {
    return {
      sourceType: "asset_purchase",
      debitAccount: "Peralatan & Aset Tetap",
      creditAccount: methodLabel,
    };
  }

  return {
    sourceType: "expense_other",
    debitAccount: `Beban ${cleanCategory}`,
    creditAccount: methodLabel,
  };
}

export function formatBookkeepingDescription(params: {
  direction: BookkeepingDirection;
  method: BookkeepingMethod;
  category: string;
  description: string;
}): string {
  const dirLabel =
    params.direction === "income"
      ? "MASUK"
      : params.direction === "capital"
        ? "MODAL"
        : "KELUAR";
  const methodLabel = params.method === "cash" ? "Tunai" : "Transfer";
  return `[${dirLabel} | ${methodLabel} | ${params.category.trim()}] ${params.description.trim()}`;
}

export function parseBookkeepingDescription(params: {
  rawDescription: string;
  sourceType: AccountingJournalSourceType;
  debitAccount: string;
  creditAccount: string;
}): {
  direction: BookkeepingDirection;
  method: BookkeepingMethod;
  category: string;
  description: string;
} {
  const raw = String(params.rawDescription ?? "").trim();
  const unifiedMatch = raw.match(
    /^\[(MASUK|KELUAR|MODAL)\s*\|\s*(Tunai|Transfer)\s*\|\s*([^\]]+)\]\s*(.*)$/i
  );
  if (unifiedMatch) {
    const dirToken = (unifiedMatch[1] ?? "").toUpperCase();
    const methodToken = (unifiedMatch[2] ?? "").toLowerCase();
    return {
      direction:
        dirToken === "MASUK"
          ? "income"
          : dirToken === "MODAL"
            ? "capital"
            : "expense",
      method: methodToken === "tunai" ? "cash" : "transfer",
      category: (unifiedMatch[3] ?? "").trim() || "Operasional Lainnya",
      description: (unifiedMatch[4] ?? "").trim() || raw,
    };
  }

  const legacyTfMatch = raw.match(/^\[TF - ([^\]]+)\]\s*(.*)$/);
  if (legacyTfMatch) {
    return {
      direction: "expense",
      method: "transfer",
      category: (legacyTfMatch[1] ?? "").trim() || "Operasional Floor/Kasir",
      description: (legacyTfMatch[2] ?? "").trim() || raw,
    };
  }

  const direction = resolveBookkeepingDirectionFromJournal({
    source_type: params.sourceType,
  });
  const method = resolveBookkeepingMethodFromJournal({
    debit_account: params.debitAccount,
    credit_account: params.creditAccount,
    source_type: params.sourceType,
  });
  const fallbackCategory =
    params.sourceType === "other_income"
      ? "Pendapatan Lain-Lain"
      : params.sourceType === "owner_capital"
        ? "Setoran Modal Pemilik"
        : params.sourceType === "expense_salary"
          ? "Gaji Staff"
          : params.sourceType === "expense_rent"
            ? "Sewa Tempat"
            : params.sourceType === "expense_utility"
              ? "Listrik, Air & Gas"
              : params.sourceType === "asset_purchase"
                ? "Pembelian Aset"
                : "Operasional Lainnya";

  return {
    direction,
    method,
    category: fallbackCategory,
    description: raw,
  };
}

export interface BookkeepingEntryView {
  id: string;
  journalNo: string;
  entryDate: string;
  direction: BookkeepingDirection;
  method: BookkeepingMethod;
  category: string;
  description: string;
  amount: number;
  sourceType: AccountingJournalSourceType;
  createdAt: string;
  actorName: string;
  editable: boolean;
}

export interface BookkeepingDailyGroup {
  entryDate: string;
  entries: BookkeepingEntryView[];
  dailyIncome: number;
  dailyExpense: number;
  dailyCapital: number;
  dailyNet: number;
}

export interface BookkeepingReportSummary {
  dailyGroups: BookkeepingDailyGroup[];
  grandTotalIncome: number;
  grandTotalExpense: number;
  grandTotalCapital: number;
  grandNet: number;
  totalCount: number;
  daysCount: number;
}

/**
 * Mengelompokkan seluruh entri pembukuan 2 arah (Uang Masuk, Uang Keluar, Modal)
 * per hari WIB beserta Sub Total harian & Grand Total akumulasi rentang tanggal.
 */
export function groupBookkeepingEntriesByDate(
  entries: ReadonlyArray<BookkeepingEntryView>,
  sortOrder: "desc" | "asc" = "desc"
): BookkeepingReportSummary {
  const bucketMap = new Map<string, BookkeepingEntryView[]>();

  for (const entry of entries) {
    const day = entry.entryDate?.slice(0, 10) || "1970-01-01";
    const list = bucketMap.get(day) ?? [];
    list.push(entry);
    bucketMap.set(day, list);
  }

  const sortedDates = Array.from(bucketMap.keys()).sort((a, b) =>
    sortOrder === "asc" ? a.localeCompare(b) : b.localeCompare(a)
  );

  let grandTotalIncome = 0;
  let grandTotalExpense = 0;
  let grandTotalCapital = 0;

  const dailyGroups: BookkeepingDailyGroup[] = sortedDates.map((entryDate) => {
    const dayEntries = [...(bucketMap.get(entryDate) ?? [])].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    let dailyIncome = 0;
    let dailyExpense = 0;
    let dailyCapital = 0;

    for (const item of dayEntries) {
      if (item.direction === "income") {
        dailyIncome += item.amount;
      } else if (item.direction === "capital") {
        dailyCapital += item.amount;
      } else {
        dailyExpense += item.amount;
      }
    }

    grandTotalIncome += dailyIncome;
    grandTotalExpense += dailyExpense;
    grandTotalCapital += dailyCapital;

    return {
      entryDate,
      entries: dayEntries,
      dailyIncome,
      dailyExpense,
      dailyCapital,
      dailyNet: dailyIncome - dailyExpense,
    };
  });

  return {
    dailyGroups,
    grandTotalIncome,
    grandTotalExpense,
    grandTotalCapital,
    grandNet: grandTotalIncome - grandTotalExpense,
    totalCount: entries.length,
    daysCount: dailyGroups.length,
  };
}

export interface ComputedFinancialStatementsInput {
  journals: ReadonlyArray<
    Pick<
      AccountingJournalRow,
      | "source_type"
      | "debit_account"
      | "credit_account"
      | "amount"
      | "reference_id"
    >
  >;
  paidOrders: ReadonlyArray<{
    source: string;
    order_type: string;
    total: number;
    tax_amount: number | null;
    is_entertain?: boolean | null;
  }>;
  refundAmount: number;
  ingredients: ReadonlyArray<{
    current_stock: number;
    unit_cost: number;
  }>;
  suppliers: ReadonlyArray<{
    payable_balance: number;
  }>;
  purchaseOrders: ReadonlyArray<{
    paid_amount: number;
  }>;
  wasteLogs: ReadonlyArray<{
    cost_amount: number;
  }>;
  periodLabel: string;
  poPpnInputAmount?: number;
  cumulativeBalanceSheet?: {
    journalsUpToEnd: ReadonlyArray<
      Pick<
        AccountingJournalRow,
        | "source_type"
        | "debit_account"
        | "credit_account"
        | "amount"
        | "reference_id"
      >
    >;
    paidOrdersUpToEndTotal?: number;
    refundsUpToEndTotal?: number;
    poPaidUpToEndTotal?: number;
  } | null;
}

export interface ComputedFinancialStatementsOutput {
  kpi: {
    totalRevenue: number;
    posRevenue: number;
    otherIncome: number;
    totalCogs: number;
    cogsPercent: number;
    netProfit: number;
    netMarginPercent: number;
    inventoryValue: number;
    supplierPayable: number;
  };
  incomeStatement: {
    dineInRevenue: number;
    takeawayRevenue: number;
    qrTableRevenue: number;
    otherIncome: number;
    refundAmount: number;
    totalRevenue: number;
    cogsAmount: number;
    grossProfit: number;
    salaryExpense: number;
    rentExpense: number;
    utilityExpense: number;
    wasteExpense: number;
    opnameExpense: number;
    stockOutExpense: number;
    otherExpense: number;
    totalOperatingExpenses: number;
    netProfit: number;
  };
  balanceSheet: {
    cashAndBank: number;
    inventoryValue: number;
    totalCurrentAssets: number;
    kitchenEquipment: number;
    tablesAndChairs: number;
    accumulatedDepreciation: number;
    totalFixedAssets: number;
    totalAssets: number;
    supplierPayables: number;
    taxPayables: number;
    totalLiabilities: number;
    ownerCapital: number;
    currentEarnings: number;
    totalEquity: number;
    totalLiabilitiesAndEquity: number;
  };
  cashFlow: {
    cashFromCustomers: number;
    cashFromOtherIncome: number;
    cashToSuppliers: number;
    cashForSalaries: number;
    cashForOperatingExpenses: number;
    netOperatingCashFlow: number;
    equipmentPurchases: number;
    ownerCapitalInflow: number;
    netInvestingCashFlow: number;
    netCashIncrease: number;
  };
  taxSummary: {
    ppnOutput: number;
    ppnInput: number;
    ppnPayable: number;
    pph21: number;
    pphFinalUmkm: number;
    rows: Array<{
      taxType: string;
      period: string;
      dppAmount: number;
      rateLabel: string;
      taxAmount: number;
      status: "Ready" | "Draft" | "Lunas";
    }>;
  };
}

/**
 * Mesin kalkulasi Laporan Keuangan F&B terpusat (Laba Rugi, Neraca, Arus Kas, & Pajak).
 * Memastikan pendapatan non-POS (`other_income`), pemakaian gudang (`stock_out`),
 * pembelian stok tunai/transfer (`stock_in`), setoran modal (`owner_capital`), dan
 * pajak aktual order tersinkron konsisten tanpa angka estimasi ganda.
 */
export function computeFinancialStatements(
  input: ComputedFinancialStatementsInput
): ComputedFinancialStatementsOutput {
  let orderQrTotal = 0;
  let orderDineInManualTotal = 0;
  let orderTakeawayTotal = 0;
  let collectedOrderTax = 0;
  let nonEntertainPaidCount = 0;

  for (const ord of input.paidOrders) {
    if (Boolean(ord.is_entertain)) continue;
    nonEntertainPaidCount += 1;
    const tot = Number(ord.total ?? 0);
    collectedOrderTax += Number(ord.tax_amount ?? 0);
    if (ord.source === "customer_qr") {
      orderQrTotal += tot;
    } else if (ord.order_type === "takeaway") {
      orderTakeawayTotal += tot;
    } else {
      orderDineInManualTotal += tot;
    }
  }

  const historicalRevenueJournals = input.journals
    .filter((j) => j.source_type === "order_paid" && !j.reference_id)
    .reduce((s, j) => s + Number(j.amount ?? 0), 0);

  const dineInRevenue =
    orderDineInManualTotal + roundRupiah(historicalRevenueJournals * 0.55);
  const takeawayRevenue =
    orderTakeawayTotal + roundRupiah(historicalRevenueJournals * 0.2);
  const qrTableRevenue =
    orderQrTotal + roundRupiah(historicalRevenueJournals * 0.25);

  const sumBySource = (src: AccountingJournalSourceType) =>
    input.journals
      .filter((j) => j.source_type === src)
      .reduce((s, j) => s + Number(j.amount ?? 0), 0);

  const otherIncomeFromJournals = sumBySource("other_income");
  const isOpnameSource = (src: AccountingJournalSourceType) =>
    src === "opname" || src === "central_opname";
  const opnameSurplusIncome = input.journals
    .filter(
      (j) =>
        isOpnameSource(j.source_type) &&
        j.credit_account.toLowerCase().includes("pendapatan")
    )
    .reduce((s, j) => s + Number(j.amount ?? 0), 0);
  const otherIncome = otherIncomeFromJournals + opnameSurplusIncome;

  const posGrossRevenue = dineInRevenue + takeawayRevenue + qrTableRevenue;
  const posRevenue = Math.max(0, posGrossRevenue - input.refundAmount);
  const totalRevenue = Math.max(0, posGrossRevenue + otherIncome - input.refundAmount);

  const cogsFromJournals = sumBySource("order_cogs");
  const cogsAmount =
    cogsFromJournals > 0
      ? cogsFromJournals
      : nonEntertainPaidCount > 0
        ? roundRupiah(posRevenue * 0.32)
        : 0;

  const grossProfit = totalRevenue - cogsAmount;

  const salaryExpense = sumBySource("expense_salary");
  const rentExpense = sumBySource("expense_rent");
  const utilityExpense = sumBySource("expense_utility");
  const wasteFromLogs = input.wasteLogs.reduce(
    (s, w) => s + Number(w.cost_amount ?? 0),
    0
  );
  const wasteExpense = Math.max(wasteFromLogs, sumBySource("waste"));
  const opnameExpense = input.journals
    .filter(
      (j) =>
        isOpnameSource(j.source_type) &&
        j.debit_account.toLowerCase().includes("beban")
    )
    .reduce((s, j) => s + Number(j.amount ?? 0), 0);
  const stockOutExpense = sumBySource("stock_out");
  const otherExpense = sumBySource("expense_other");

  const totalOperatingExpenses =
    salaryExpense +
    rentExpense +
    utilityExpense +
    wasteExpense +
    opnameExpense +
    stockOutExpense +
    otherExpense;

  const netProfit = grossProfit - totalOperatingExpenses;

  const inventoryValue = roundRupiah(
    input.ingredients.reduce(
      (s, i) => s + Number(i.current_stock ?? 0) * Number(i.unit_cost ?? 0),
      0
    )
  );
  const supplierPayables = input.suppliers.reduce(
    (s, sup) => s + Number(sup.payable_balance ?? 0),
    0
  );

  // Pajak: PPN/PB1 keluaran dari order aktual, PPN masukan dari PO diterima/lunas
  const ppnOutput = roundRupiah(collectedOrderTax);
  const ppnInput = roundRupiah(Math.max(0, Number(input.poPpnInputAmount ?? 0)));
  const ppnPayable = Math.max(0, ppnOutput - ppnInput);
  const pph21 = roundRupiah(salaryExpense * 0.05);
  const pphFinalUmkm = roundRupiah(totalRevenue * 0.005);

  const taxPayables = ppnPayable;
  const totalLiabilities = supplierPayables + taxPayables;

  // Arus Kas periode aktif (PO langsung lunas + pelunasan tempo po_paid/central_po_paid + stock_in tunai/transfer)
  const paidPoTotal = input.purchaseOrders.reduce(
    (s, p) => s + Number(p.paid_amount ?? 0),
    0
  );
  const poJournalPaidTotal =
    sumBySource("po_paid") + sumBySource("central_po_paid");
  const cashStockInTotal = input.journals
    .filter((j) => {
      if (j.source_type !== "stock_in") return false;
      const credit = j.credit_account.toLowerCase();
      return (
        credit.includes("kas") ||
        credit.includes("bank") ||
        credit.includes("transfer") ||
        credit.includes("tunai")
      );
    })
    .reduce((s, j) => s + Number(j.amount ?? 0), 0);

  const cashToSuppliers = paidPoTotal + poJournalPaidTotal + cashStockInTotal;
  const cashForOperatingExpenses = rentExpense + utilityExpense + otherExpense;
  const netOperatingCashFlow =
    totalRevenue - cashToSuppliers - salaryExpense - cashForOperatingExpenses;

  const periodOwnerCapital = sumBySource("owner_capital");
  const equipmentPurchases = sumBySource("asset_purchase");
  const netInvestingCashFlow = -equipmentPurchases;
  const netCashIncrease =
    netOperatingCashFlow + netInvestingCashFlow + periodOwnerCapital;

  // Neraca (Balance Sheet): gunakan data kumulatif s/d akhir periode bila tersedia agar Modal & Aset Tetap historis tidak hilang
  const cum = input.cumulativeBalanceSheet;
  const bsJournals = cum ? cum.journalsUpToEnd : input.journals;
  const cumSumBySource = (src: AccountingJournalSourceType) =>
    bsJournals
      .filter((j) => j.source_type === src)
      .reduce((s, j) => s + Number(j.amount ?? 0), 0);

  const kitchenEquipment =
    bsJournals
      .filter(
        (j) =>
          j.source_type === "asset_purchase" &&
          (j.debit_account.toLowerCase().includes("dapur") ||
            j.debit_account.toLowerCase().includes("peralatan"))
      )
      .reduce((s, j) => s + Number(j.amount ?? 0), 0) || 0;

  const tablesAndChairs =
    bsJournals
      .filter(
        (j) =>
          j.source_type === "asset_purchase" &&
          j.debit_account.toLowerCase().includes("meja")
      )
      .reduce((s, j) => s + Number(j.amount ?? 0), 0) || 0;

  const accumulatedDepreciation = roundRupiah(
    (kitchenEquipment + tablesAndChairs) * 0.1
  );
  const totalFixedAssets =
    kitchenEquipment + tablesAndChairs - accumulatedDepreciation;

  const ownerCapital = cum ? cumSumBySource("owner_capital") : periodOwnerCapital;

  let cashAndBank = Math.max(0, netCashIncrease);
  if (cum) {
    const cumHistPos = bsJournals
      .filter((j) => j.source_type === "order_paid" && !j.reference_id)
      .reduce((s, j) => s + Number(j.amount ?? 0), 0);
    const cumOpnameIncome = bsJournals
      .filter(
        (j) =>
          isOpnameSource(j.source_type) &&
          j.credit_account.toLowerCase().includes("pendapatan")
      )
      .reduce((s, j) => s + Number(j.amount ?? 0), 0);
    const cumRevenue = Math.max(
      0,
      Number(cum.paidOrdersUpToEndTotal ?? 0) +
        cumHistPos +
        cumSumBySource("other_income") +
        cumOpnameIncome -
        Number(cum.refundsUpToEndTotal ?? 0)
    );
    const cumPoPaid =
      Number(cum.poPaidUpToEndTotal ?? 0) +
      cumSumBySource("po_paid") +
      cumSumBySource("central_po_paid");
    const cumCashStockIn = bsJournals
      .filter((j) => {
        if (j.source_type !== "stock_in") return false;
        const credit = j.credit_account.toLowerCase();
        return (
          credit.includes("kas") ||
          credit.includes("bank") ||
          credit.includes("transfer") ||
          credit.includes("tunai")
        );
      })
      .reduce((s, j) => s + Number(j.amount ?? 0), 0);
    const cumCashToSuppliers = cumPoPaid + cumCashStockIn;
    const cumSalaries = cumSumBySource("expense_salary");
    const cumOpCashExpenses =
      cumSumBySource("expense_rent") +
      cumSumBySource("expense_utility") +
      cumSumBySource("expense_other");
    const cumEquipment = cumSumBySource("asset_purchase");
    const cumNetCash =
      cumRevenue -
      cumCashToSuppliers -
      cumSalaries -
      cumOpCashExpenses -
      cumEquipment +
      ownerCapital;
    cashAndBank = Math.max(0, cumNetCash);
  }

  const totalCurrentAssets = cashAndBank + inventoryValue;
  const totalAssets = totalCurrentAssets + totalFixedAssets;

  const currentEarnings = totalAssets - totalLiabilities - ownerCapital;
  const totalEquity = ownerCapital + currentEarnings;
  const totalLiabilitiesAndEquity = totalLiabilities + totalEquity;

  return {
    kpi: {
      totalRevenue,
      posRevenue,
      otherIncome,
      totalCogs: cogsAmount,
      cogsPercent:
        totalRevenue > 0
          ? Number(((cogsAmount / totalRevenue) * 100).toFixed(1))
          : 0,
      netProfit,
      netMarginPercent:
        totalRevenue > 0
          ? Number(((netProfit / totalRevenue) * 100).toFixed(1))
          : 0,
      inventoryValue,
      supplierPayable: supplierPayables,
    },
    incomeStatement: {
      dineInRevenue,
      takeawayRevenue,
      qrTableRevenue,
      otherIncome,
      refundAmount: input.refundAmount,
      totalRevenue,
      cogsAmount,
      grossProfit,
      salaryExpense,
      rentExpense,
      utilityExpense,
      wasteExpense,
      opnameExpense,
      stockOutExpense,
      otherExpense,
      totalOperatingExpenses,
      netProfit,
    },
    balanceSheet: {
      cashAndBank,
      inventoryValue,
      totalCurrentAssets,
      kitchenEquipment,
      tablesAndChairs,
      accumulatedDepreciation,
      totalFixedAssets,
      totalAssets,
      supplierPayables,
      taxPayables,
      totalLiabilities,
      ownerCapital,
      currentEarnings,
      totalEquity,
      totalLiabilitiesAndEquity,
    },
    cashFlow: {
      cashFromCustomers: posRevenue,
      cashFromOtherIncome: otherIncome,
      cashToSuppliers,
      cashForSalaries: salaryExpense,
      cashForOperatingExpenses,
      netOperatingCashFlow,
      equipmentPurchases,
      ownerCapitalInflow: periodOwnerCapital,
      netInvestingCashFlow,
      netCashIncrease,
    },
    taxSummary: {
      ppnOutput,
      ppnInput,
      ppnPayable,
      pph21,
      pphFinalUmkm,
      rows: [
        {
          taxType: "PPN / PB1 Keluaran (Aktual Order)",
          period: input.periodLabel,
          dppAmount: posRevenue,
          rateLabel: ppnOutput > 0 ? "Aktual POS" : "Non-Aktif (0%)",
          taxAmount: ppnOutput,
          status: ppnOutput > 0 ? "Ready" : "Draft",
        },
        {
          taxType: "PPN Masukan (PO Bahan Baku)",
          period: input.periodLabel,
          dppAmount: cogsAmount,
          rateLabel: ppnInput > 0 ? "Aktual PO" : "0%",
          taxAmount: ppnInput,
          status: ppnInput > 0 ? "Ready" : "Draft",
        },
        {
          taxType: "PPh 21 Karyawan",
          period: input.periodLabel,
          dppAmount: salaryExpense,
          rateLabel: "5%",
          taxAmount: pph21,
          status: "Ready",
        },
        {
          taxType: "PPh Final UMKM (PP 55)",
          period: input.periodLabel,
          dppAmount: totalRevenue,
          rateLabel: "0.5%",
          taxAmount: pphFinalUmkm,
          status: "Draft",
        },
      ],
    },
  };
}

/**
 * Batas waktu cut-off (09:00 WIB pada 25 Des 2026) untuk auto-konversi satu kali
 * seluruh entri pembukuan lama yang masih berstatus Transfer sebelum pembaruan menjadi Kas Tunai.
 */
export const LEGACY_TRANSFER_TO_CASH_CUTOFF_ISO = "2026-12-25T02:00:00.000Z";
export const LEGACY_TRANSFER_AUDIT_ACTION = "bookkeeping.legacy_tf_merged";

export interface LegacyBookkeepingJournalCandidate {
  id: string;
  journal_no: string;
  description: string;
  debit_account: string;
  credit_account: string;
  source_type: AccountingJournalSourceType;
  created_at: string;
}

export interface LegacyBookkeepingCashUpdate {
  id: string;
  journalNo: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
}

/**
 * Menyusun daftar pembaruan idempoten untuk mengonversi entri pembukuan manual lama
 * (sebelum cut-off dan masih berstatus Transfer) menjadi Kas Tunai agar otomatis ter-merge
 * ke Pemasukan/Pengeluaran Kas Shift tanpa mengubah entri Transfer yang dibuat setelah pembaruan.
 */
export function buildLegacyTransferToCashUpdates(
  rows: ReadonlyArray<LegacyBookkeepingJournalCandidate>,
  cutoffIso: string = LEGACY_TRANSFER_TO_CASH_CUTOFF_ISO
): LegacyBookkeepingCashUpdate[] {
  const cutoffMs = Date.parse(cutoffIso);
  const updates: LegacyBookkeepingCashUpdate[] = [];

  for (const row of rows) {
    if (
      !isEditableManualJournal({
        journal_no: row.journal_no,
        source_type: row.source_type,
      })
    ) {
      continue;
    }

    if (Number.isFinite(cutoffMs)) {
      const createdMs = Date.parse(String(row.created_at ?? ""));
      if (!Number.isFinite(createdMs) || createdMs > cutoffMs) {
        continue;
      }
    }

    const parsed = parseBookkeepingDescription({
      rawDescription: row.description,
      sourceType: row.source_type,
      debitAccount: row.debit_account,
      creditAccount: row.credit_account,
    });

    if (parsed.method !== "transfer") {
      continue;
    }

    const fallbackAccounts = mapBookkeepingEntryToAccounting({
      direction: parsed.direction,
      method: "cash",
      category: parsed.category,
    });
    const isIncomeSide =
      parsed.direction === "income" || parsed.direction === "capital";

    const nextDescription = formatBookkeepingDescription({
      direction: parsed.direction,
      method: "cash",
      category: parsed.category,
      description: parsed.description,
    });

    const rawDebit = String(row.debit_account ?? "").trim();
    const rawCredit = String(row.credit_account ?? "").trim();

    const debitAccount = isIncomeSide
      ? "Kas Tunai"
      : rawDebit && !rawDebit.toLowerCase().includes("bank")
        ? rawDebit
        : fallbackAccounts.debitAccount;

    const creditAccount = isIncomeSide
      ? rawCredit && !rawCredit.toLowerCase().includes("bank")
        ? rawCredit
        : fallbackAccounts.creditAccount
      : "Kas Tunai";

    updates.push({
      id: row.id,
      journalNo: row.journal_no,
      description: nextDescription,
      debitAccount,
      creditAccount,
    });
  }

  return updates;
}
