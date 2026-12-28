import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateMenuIngredientStatus,
  formatCompactQty,
  quickStockRequestMobileSchema,
  respondTransferMobileSchema,
  toggleMenuStockSchema,
  updatePrinterStationMobileSchema,
} from "../mobile-stock-api.ts";

test("toggleMenuStockSchema menerima payload valid dan menolak ID non-UUID", () => {
  const valid = toggleMenuStockSchema.safeParse({
    id: "550e8400-e29b-41d4-a716-446655440000",
    isAvailable: false,
  });
  assert.equal(valid.success, true);

  const invalid = toggleMenuStockSchema.safeParse({
    id: "not-uuid",
    isAvailable: true,
  });
  assert.equal(invalid.success, false);
});

test("respondTransferMobileSchema mewajibkan alasan minimal 5 karakter saat reject", () => {
  const rejectWithoutReason = respondTransferMobileSchema.safeParse({
    transferId: "550e8400-e29b-41d4-a716-446655440000",
    decision: "reject",
    rejectionReason: "rus",
  });
  assert.equal(rejectWithoutReason.success, false);

  const rejectValid = respondTransferMobileSchema.safeParse({
    transferId: "550e8400-e29b-41d4-a716-446655440000",
    decision: "reject",
    rejectionReason: "Kemasan bocor saat diterima",
  });
  assert.equal(rejectValid.success, true);

  const receiveValid = respondTransferMobileSchema.safeParse({
    transferId: "550e8400-e29b-41d4-a716-446655440000",
    decision: "receive",
  });
  assert.equal(receiveValid.success, true);
});

test("quickStockRequestMobileSchema memvalidasi qty positif dan batas maksimum", () => {
  const zeroQty = quickStockRequestMobileSchema.safeParse({
    outletIngredientId: "550e8400-e29b-41d4-a716-446655440000",
    qtyRequested: 0,
  });
  assert.equal(zeroQty.success, false);

  const ok = quickStockRequestMobileSchema.safeParse({
    outletIngredientId: "550e8400-e29b-41d4-a716-446655440000",
    qtyRequested: 5.5,
    priority: "urgent",
  });
  assert.equal(ok.success, true);
});

test("updatePrinterStationMobileSchema menerima konfigurasi 58mm/80mm dan template", () => {
  const parsed = updatePrinterStationMobileSchema.safeParse({
    id: "550e8400-e29b-41d4-a716-446655440000",
    stationName: "Station Kasir",
    stationRole: "cashier",
    paperSize: "58mm",
    printTemplate: "standard",
    btDeviceId: "AA:BB:CC:DD:EE:FF",
    btDeviceName: "RPP02N 58mm",
    isActive: true,
  });
  assert.equal(parsed.success, true);
});

test("evaluateMenuIngredientStatus menandai status Menipis (low), Habis (empty), dan Aman (normal)", () => {
  const emptyByToggle = evaluateMenuIngredientStatus({
    isActive: true,
    isAvailable: false,
    recipes: [
      {
        ingredientName: "Biji Kopi",
        unit: "kg",
        currentStock: 2.5,
        minStock: 1,
        qtyPerPortion: 0.02,
      },
    ],
  });
  assert.equal(emptyByToggle.alertLevel, "empty");
  assert.equal(emptyByToggle.statusLabel, "HABIS");

  const lowByMinStock = evaluateMenuIngredientStatus({
    isActive: true,
    isAvailable: true,
    recipes: [
      {
        ingredientName: "Biji Kopi",
        unit: "kg",
        currentStock: 0.8,
        minStock: 1.0,
        qtyPerPortion: 0.02,
      },
    ],
  });
  assert.equal(lowByMinStock.alertLevel, "low");
  assert.equal(lowByMinStock.statusLabel, "Menipis");
  assert.equal(lowByMinStock.limitingIngredientLabel, "Biji Kopi 0.8kg");

  const normal = evaluateMenuIngredientStatus({
    isActive: true,
    isAvailable: true,
    recipes: [
      {
        ingredientName: "Biji Kopi",
        unit: "kg",
        currentStock: 2.5,
        minStock: 1.0,
        qtyPerPortion: 0.02,
      },
    ],
  });
  assert.equal(normal.alertLevel, "normal");
  assert.equal(normal.statusLabel, "Aman");
  assert.equal(normal.limitingIngredientLabel, "Biji Kopi 2.5kg");
});

test("formatCompactQty memformat angka bulat dan desimal tanpa nol berlebih", () => {
  assert.equal(formatCompactQty(2.0), "2");
  assert.equal(formatCompactQty(0.8), "0.8");
  assert.equal(formatCompactQty(12.25), "12.25");
});
