import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMobileIncomeCategories,
  createMobileBookkeepingSchema,
  deleteMobileBookkeepingSchema,
  shiftHistoryRangeSchema,
} from "../mobile-shift-api.ts";

const VALID_UUID = "33333333-3333-4333-8333-333333333333";

test("shiftHistoryRangeSchema memvalidasi format YYYY-MM-DD", () => {
  assert.equal(
    shiftHistoryRangeSchema.safeParse({
      historyStartDate: "2026-12-17",
      historyEndDate: "2026-12-24",
    }).success,
    true
  );

  assert.equal(
    shiftHistoryRangeSchema.safeParse({
      historyStartDate: "24-12-2026",
      historyEndDate: "2026-12-24",
    }).success,
    false
  );
});

test("createMobileBookkeepingSchema menerima Uang Masuk & Keluar valid dan menolak nominal non-integer", () => {
  assert.equal(
    createMobileBookkeepingSchema.safeParse({
      entryDate: "2026-12-24",
      direction: "income",
      method: "cash",
      category: "Modal Tambahan",
      description: "Modal dari owner",
      amount: 200000,
    }).success,
    true
  );

  assert.equal(
    createMobileBookkeepingSchema.safeParse({
      entryDate: "2026-12-24",
      direction: "expense",
      method: "transfer",
      category: "Belanja Bahan",
      description: "Beli biji kopi",
      amount: 450000,
    }).success,
    true
  );

  assert.equal(
    createMobileBookkeepingSchema.safeParse({
      direction: "expense",
      method: "cash",
      category: "Belanja Bahan",
      description: "A",
      amount: 10000,
    }).success,
    false
  );

  assert.equal(
    createMobileBookkeepingSchema.safeParse({
      direction: "income",
      method: "cash",
      category: "Modal Tambahan",
      description: "Pecahan invalid",
      amount: 12500.5,
    }).success,
    false
  );
});

test("deleteMobileBookkeepingSchema menerima UUID valid dan menolak string biasa", () => {
  assert.equal(deleteMobileBookkeepingSchema.safeParse({ id: VALID_UUID }).success, true);
  assert.equal(deleteMobileBookkeepingSchema.safeParse({ id: "invalid" }).success, false);
});

test("buildMobileIncomeCategories menyertakan Modal Tambahan dan kategori pemasukan standar", () => {
  const cats = buildMobileIncomeCategories();
  assert.ok(cats.includes("Modal Tambahan"));
  assert.ok(cats.includes("Reservasi / Event"));
});
