import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FAQ_CATEGORIES,
  filterFaqItems,
  GROUP_FAQ_ITEMS,
  REFUND_PROCEDURE_STEPS,
  REFUND_STATUS_RULES,
  TERMS_SECTIONS,
} from "../group-policies.ts";

describe("src/lib/group-policies.ts", () => {
  it("menyaring FAQ berdasarkan kategori dan kata kunci pencarian secara akurat", () => {
    const all = filterFaqItems(GROUP_FAQ_ITEMS, "semua", "");
    assert.equal(all.length, GROUP_FAQ_ITEMS.length);

    const paymentOnly = filterFaqItems(GROUP_FAQ_ITEMS, "pembayaran", "");
    assert.ok(paymentOnly.length > 0);
    assert.ok(paymentOnly.every((item) => item.category === "pembayaran"));

    const qrisSearch = filterFaqItems(GROUP_FAQ_ITEMS, "semua", "qris");
    assert.ok(qrisSearch.length >= 1);
    assert.ok(
      qrisSearch.some(
        (item) =>
          item.question.toLowerCase().includes("qris") ||
          item.answer.toLowerCase().includes("qris")
      )
    );

    const emptySearch = filterFaqItems(
      GROUP_FAQ_ITEMS,
      "semua",
      "kata_kunci_tidak_ada_xyz"
    );
    assert.equal(emptySearch.length, 0);
  });

  it("memuat aturan refund untuk seluruh status order penting dan pembatasan SERVED khusus Owner", () => {
    const statuses = REFUND_STATUS_RULES.map((r) => r.statusBadge);
    assert.ok(statuses.includes("PENDING"));
    assert.ok(statuses.includes("PAID / READY"));
    assert.ok(statuses.includes("SERVED"));
    assert.ok(statuses.includes("EXPIRED"));

    const servedRule = REFUND_STATUS_RULES.find(
      (r) => r.statusBadge === "SERVED"
    );
    assert.ok(servedRule);
    assert.match(servedRule.actor, /owner/i);
    assert.match(servedRule.details.join(" "), /kesalahan.*outlet/i);

    assert.equal(REFUND_PROCEDURE_STEPS.length, 3);
    assert.ok(FAQ_CATEGORIES.length >= 5);
    assert.ok(TERMS_SECTIONS.length >= 5);
  });
});
