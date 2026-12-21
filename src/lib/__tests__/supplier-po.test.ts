import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeDefaultDueDateWib,
  evaluatePoDueDateStatus,
  formatSupplierPaymentTermLabel,
  isImmediateSettlementPaymentType,
  resolvePoPayoffCreditAccount,
  resolvePoReceiveCreditAccount,
} from "../supplier-po.ts";

describe("src/lib/supplier-po.ts", () => {
  it("membedakan jenis pembayaran langsung vs tempo/kredit serta akun kreditnya", () => {
    assert.equal(isImmediateSettlementPaymentType("Tunai"), true);
    assert.equal(isImmediateSettlementPaymentType("Transfer"), true);
    assert.equal(isImmediateSettlementPaymentType("COD"), true);
    assert.equal(isImmediateSettlementPaymentType("Tempo"), false);
    assert.equal(isImmediateSettlementPaymentType("Konsinyasi"), false);

    assert.equal(resolvePoReceiveCreditAccount("Tunai"), "Kas Tunai");
    assert.equal(resolvePoReceiveCreditAccount("Transfer"), "Bank / Transfer");
    assert.equal(resolvePoReceiveCreditAccount("COD"), "Kas & Bank");
    assert.equal(resolvePoReceiveCreditAccount("Tempo"), "Hutang Usaha");
    assert.equal(resolvePoPayoffCreditAccount("cash"), "Kas Tunai");
    assert.equal(resolvePoPayoffCreditAccount("transfer"), "Bank / Transfer");
  });

  it("menghitung tanggal jatuh tempo dan format label termin tempo dengan tepat", () => {
    assert.equal(computeDefaultDueDateWib("2026-12-18", 14), "2027-01-01");
    assert.equal(computeDefaultDueDateWib("2026-12-18", 0), "2026-12-18");
    assert.equal(formatSupplierPaymentTermLabel("Tempo", 14), "Tempo (14 Hari)");
    assert.equal(formatSupplierPaymentTermLabel("Tunai", 14), "Tunai");
    assert.equal(formatSupplierPaymentTermLabel("Konsinyasi", 30), "Konsinyasi (30 Hari)");
  });

  it("mengevaluasi status jatuh tempo PO (overdue, due_soon, upcoming, settled)", () => {
    const overdue = evaluatePoDueDateStatus({
      dueDate: "2026-12-15",
      status: "diterima",
      todayWib: "2026-12-18",
    });
    assert.equal(overdue.kind, "overdue");
    assert.match(overdue.label, /Lewat Tempo H\+3/);

    const dueSoon = evaluatePoDueDateStatus({
      dueDate: "2026-12-20",
      status: "pending",
      todayWib: "2026-12-18",
    });
    assert.equal(dueSoon.kind, "due_soon");

    const upcoming = evaluatePoDueDateStatus({
      dueDate: "2026-12-28",
      status: "diterima",
      todayWib: "2026-12-18",
    });
    assert.equal(upcoming.kind, "upcoming");

    const settled = evaluatePoDueDateStatus({
      dueDate: "2026-12-15",
      status: "lunas",
      todayWib: "2026-12-18",
    });
    assert.equal(settled.kind, "settled");
  });
});
