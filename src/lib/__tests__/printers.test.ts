import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildStationPrintJobsForOrder,
  DEFAULT_CASHIER_PRINT_PREFERENCES,
  normalizeCashierPrintPreferences,
  resolveAutoPrintPaperSizeOverride,
  resolveEffectiveStationRole,
  resolvePreferredPaperSizeForStations,
  resolveTargetStationsForAutoPrint,
} from "../print-preferences.ts";
import {
  BLUETOOTH_AUTO_RECONNECT_DELAYS_MS,
  buildSamplePrinterPreviewLines,
  collectDisconnectedReconnectTargets,
  filterFailedStationTargets,
  filterPrinterStations,
  inferStationRoleFromName,
  mapPrinterStationRow,
  resolveAutoReconnectDelayMs,
  resolveStationsForSlipMode,
  selectMatchingPermittedBluetoothDevice,
} from "../printers.ts";
import type { OrderReceiptDetail } from "../../server/cashier.ts";

describe("src/lib/printers.ts", () => {
  it("memetakan baris printer_stations dari DB beserta fallback aman", () => {
    const outletMap = new Map([
      ["out-1", "LATTESPACE"],
      ["out-2", "SAIKO RAMEN"],
    ]);

    const mapped = mapPrinterStationRow(
      {
        id: "st-1",
        outlet_id: "out-1",
        station_name: "Dapur Utama",
        station_role: "kitchen",
        print_template: "compact",
        paper_size: "80mm",
        bt_device_id: "bt-123",
        bt_device_name: "Xprinter-80",
        is_active: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        deleted_at: null,
      },
      outletMap
    );

    assert.equal(mapped.id, "st-1");
    assert.equal(mapped.outletName, "LATTESPACE");
    assert.equal(mapped.stationName, "Dapur Utama");
    assert.equal(mapped.stationRole, "kitchen");
    assert.equal(mapped.printTemplate, "compact");
    assert.equal(mapped.paperSize, "80mm");
    assert.equal(mapped.btDeviceId, "bt-123");
    assert.equal(mapped.btDeviceName, "Xprinter-80");
    assert.equal(mapped.isActive, true);
    assert.equal(mapped.deletedAt, null);
  });

  it("menebak fungsi station dari nama printer secara akurat", () => {
    assert.equal(inferStationRoleFromName("Dapur"), "kitchen");
    assert.equal(inferStationRoleFromName("Ramen Belakang"), "kitchen");
    assert.equal(inferStationRoleFromName("Bar Minuman"), "bar");
    assert.equal(inferStationRoleFromName("Checker Meja"), "checker");
    assert.equal(inferStationRoleFromName("Kasir Depan"), "cashier");
  });

  it("menyaring daftar printer berdasarkan kata kunci, kolom filter, dan status arsip", () => {
    const sampleStations = [
      mapPrinterStationRow(
        {
          id: "1",
          outlet_id: "o1",
          station_name: "Gendut Dpn",
          station_role: "cashier",
          print_template: "standard",
          paper_size: "58mm",
          bt_device_name: "RPP02N",
          is_active: true,
          deleted_at: null,
        },
        new Map([["o1", "Latte Space"]])
      ),
      mapPrinterStationRow(
        {
          id: "2",
          outlet_id: "o2",
          station_name: "Ramen Belakang",
          station_role: "kitchen",
          print_template: "compact",
          paper_size: "80mm",
          bt_device_name: "XP-80C",
          is_active: true,
          deleted_at: null,
        },
        new Map([["o2", "Saiko Ramen"]])
      ),
      mapPrinterStationRow(
        {
          id: "3",
          outlet_id: "o2",
          station_name: "Printer Lama",
          station_role: "kitchen",
          print_template: "standard",
          paper_size: "58mm",
          is_active: false,
          deleted_at: "2026-12-01T01:00:00Z",
        },
        new Map([["o2", "Saiko Ramen"]])
      ),
    ];

    assert.equal(
      filterPrinterStations(sampleStations, { showArchived: false }).length,
      2
    );
    assert.equal(
      filterPrinterStations(sampleStations, { showArchived: true }).length,
      1
    );

    const byBranch = filterPrinterStations(sampleStations, {
      query: "saiko",
      searchBy: "outletName",
    });
    assert.equal(byBranch.length, 1);
    assert.equal(byBranch[0]?.id, "2");

    const byTemplate = filterPrinterStations(sampleStations, {
      query: "ringkas",
      searchBy: "printTemplate",
    });
    assert.equal(byTemplate.length, 1);
    assert.equal(byTemplate[0]?.id, "2");

    const byBtName = filterPrinterStations(sampleStations, {
      query: "RPP02N",
      searchBy: "stationName",
    });
    assert.equal(byBtName.length, 1);
    assert.equal(byBtName[0]?.id, "1");
  });

  it("membentuk preview nota untuk station Kasir, Dapur, dan Checker", () => {
    const kitchenPreview = buildSamplePrinterPreviewLines({
      stationName: "Dapur",
      stationRole: "kitchen",
      printTemplate: "standard",
      outletName: "Latte Space",
      paperSize: "58mm",
    }).join("\n");
    assert.ok(kitchenPreview.includes("DAPUR"));
    assert.ok(kitchenPreview.includes("2 Ayam"));
    assert.ok(!kitchenPreview.includes("Rp 94.000"));

    const cashierPreview = buildSamplePrinterPreviewLines({
      stationName: "Kasir Utama",
      stationRole: "cashier",
      printTemplate: "standard",
      outletName: "Latte Space",
      paperSize: "58mm",
    }).join("\n");
    assert.ok(cashierPreview.includes("TOTAL"));
    assert.ok(cashierPreview.includes("Rp 94.000"));
  });

  it("menyaring target station auto-cetak untuk Pembayaran Lunas vs Open Bill termasuk station Bar", () => {
    const stations = [
      mapPrinterStationRow(
        {
          id: "st-kasir",
          outlet_id: "o1",
          station_name: "Kasir Depan",
          station_role: "cashier",
          print_template: "standard",
          paper_size: "58mm",
          is_active: true,
          deleted_at: null,
        },
        new Map([["o1", "Latte Space"]])
      ),
      mapPrinterStationRow(
        {
          id: "st-bar",
          outlet_id: "o1",
          station_name: "Bar Minuman",
          station_role: "checker",
          print_template: "standard",
          paper_size: "58mm",
          is_active: true,
          deleted_at: null,
        },
        new Map([["o1", "Latte Space"]])
      ),
      mapPrinterStationRow(
        {
          id: "st-kitchen",
          outlet_id: "o1",
          station_name: "Dapur Utama",
          station_role: "kitchen",
          print_template: "compact",
          paper_size: "58mm",
          is_active: true,
          deleted_at: null,
        },
        new Map([["o1", "Latte Space"]])
      ),
    ];

    assert.equal(resolveEffectiveStationRole(stations[1]!), "bar");

    const openBillTargets = resolveTargetStationsForAutoPrint({
      stations,
      prefs: DEFAULT_CASHIER_PRINT_PREFERENCES,
      trigger: "open_bill",
    });
    assert.deepEqual(
      openBillTargets.map((s) => s.id),
      ["st-kasir", "st-bar", "st-kitchen"]
    );

    const cashierPaidTargets = resolveTargetStationsForAutoPrint({
      stations,
      prefs: DEFAULT_CASHIER_PRINT_PREFERENCES,
      trigger: "cashier_paid",
    });
    assert.deepEqual(
      cashierPaidTargets.map((s) => s.id),
      ["st-kasir"]
    );

    const paidTargets = resolveTargetStationsForAutoPrint({
      stations,
      prefs: DEFAULT_CASHIER_PRINT_PREFERENCES,
      trigger: "paid",
    });
    assert.deepEqual(
      paidTargets.map((s) => s.id),
      ["st-kasir", "st-bar", "st-kitchen"]
    );

    const sampleReceipt: OrderReceiptDetail = {
      orderId: "ord-1",
      orderNo: "20261204-0001",
      outletName: "Latte Space",
      outletAddress: null,
      receiptFooter: null,
      orderType: "dine_in",
      tableName: "a.n. Andi",
      status: "pending",
      isOpenBill: true,
      currentKitchenBatch: 1,
      isEntertain: false,
      entertainReason: null,
      cashierName: "Kasir",
      paymentMethod: "cash",
      subtotal: 25000,
      discount: 0,
      discountReason: null,
      serviceRate: null,
      serviceAmount: 0,
      taxRate: null,
      taxAmount: 0,
      priceIncludesTax: false,
      total: 25000,
      amountReceived: 25000,
      changeAmount: 0,
      createdAt: "2026-12-04T03:00:00Z",
      paidAt: null,
      cancelledAt: null,
      cancelReason: null,
      refund: null,
      items: [
        {
          id: "it-1",
          productId: "p-1",
          productName: "Matcha Latte",
          unitPrice: 25000,
          qty: 1,
          note: "Ice",
          lineTotal: 25000,
          kitchenBatch: 1,
        },
      ],
    };

    const jobs = buildStationPrintJobsForOrder({
      receipt: sampleReceipt,
      stations: openBillTargets.filter((s) => s.stationRole !== "cashier"),
      onlyLatestKitchenBatch: true,
    });
    assert.equal(jobs.length, 2);
    assert.ok(Buffer.from(jobs[0]!.bytes).toString("ascii").includes("BAR: BAR MINUMAN"));
    assert.ok(Buffer.from(jobs[1]!.bytes).toString("ascii").includes("DAPUR: DAPUR UTAMA"));

    // 1. Tombol pembayaran di /kasir ("cashier_paid"): hanya 1 struk pelanggan di station Kasir
    const cashierPaidJobs = buildStationPrintJobsForOrder({
      receipt: { ...sampleReceipt, status: "paid", isOpenBill: false },
      stations: cashierPaidTargets,
      trigger: "cashier_paid",
    });
    assert.equal(cashierPaidJobs.length, 1);
    const cashierPaidAscii = Buffer.from(cashierPaidJobs[0]!.bytes).toString("ascii");
    assert.ok(cashierPaidAscii.includes("TOTAL"));
    assert.ok(!cashierPaidAscii.includes("POTONG UNTUK"));
    assert.ok(!cashierPaidAscii.includes("CHECKER"));

    // 2. Tombol Open Bill ("open_bill"): checker di Kasir + Bar + Dapur
    const openBillJobs = buildStationPrintJobsForOrder({
      receipt: sampleReceipt,
      stations: openBillTargets,
      onlyLatestKitchenBatch: true,
      trigger: "open_bill",
    });
    assert.equal(openBillJobs.length, 3);
    const openBillKasirAscii = Buffer.from(openBillJobs[0]!.bytes).toString("ascii");
    const openBillBarAscii = Buffer.from(openBillJobs[1]!.bytes).toString("ascii");
    const openBillKitchenAscii = Buffer.from(openBillJobs[2]!.bytes).toString("ascii");
    assert.ok(openBillKasirAscii.includes("CHECKER: KASIR DEPAN"));
    assert.ok(!openBillKasirAscii.includes("Subtotal"));
    assert.ok(openBillBarAscii.includes("BAR: BAR MINUMAN"));
    assert.ok(openBillKitchenAscii.includes("CHECKER: DAPUR UTAMA"));
    assert.ok(!openBillKitchenAscii.includes("Subtotal"));

    // 3. Tombol Terima Pembayaran di /order-manual ("paid"):
    //    Kasir mencetak Struk Kasir + Checker, Dapur hanya mencetak Checker
    const manualPaidJobs = buildStationPrintJobsForOrder({
      receipt: { ...sampleReceipt, status: "paid", isOpenBill: false },
      stations: paidTargets,
      onlyLatestKitchenBatch: false,
      trigger: "paid",
    });
    assert.equal(manualPaidJobs.length, 3);
    const manualKasirAscii = Buffer.from(manualPaidJobs[0]!.bytes).toString("ascii");
    const manualDapurAscii = Buffer.from(manualPaidJobs[2]!.bytes).toString("ascii");
    assert.ok(manualKasirAscii.includes("TOTAL"));
    assert.ok(manualKasirAscii.includes("POTONG UNTUK CHECKER"));
    assert.ok(manualKasirAscii.includes("CHECKER: KASIR DEPAN"));
    assert.ok(manualDapurAscii.includes("CHECKER: DAPUR UTAMA"));
    assert.ok(!manualDapurAscii.includes("Subtotal"));
  });

  it("mencocokkan 2 printer Bluetooth dengan nama model yang sama ke slot berbeda dan menyaring station per mode slip", () => {
    const devices = [
      { id: "dev-front-1", name: "RPP02N" },
      { id: "dev-kitchen-2", name: "RPP02N" },
    ];

    const first = selectMatchingPermittedBluetoothDevice(devices, {
      btDeviceId: "foreign-tablet-id-1",
      btDeviceName: "RPP02N",
      claimedDeviceIds: new Set<string>(),
    });
    assert.equal(first?.id, "dev-front-1");

    const second = selectMatchingPermittedBluetoothDevice(devices, {
      btDeviceId: "foreign-tablet-id-2",
      btDeviceName: "RPP02N",
      claimedDeviceIds: new Set<string>(["dev-front-1"]),
    });
    assert.equal(second?.id, "dev-kitchen-2");

    const outletMap = new Map([["o1", "Latte Space"]]);
    const stations = [
      mapPrinterStationRow(
        {
          id: "s-kasir",
          outlet_id: "o1",
          station_name: "Kasir Depan",
          station_role: "cashier",
          print_template: "standard",
          paper_size: "58mm",
          is_active: true,
          deleted_at: null,
        },
        outletMap
      ),
      mapPrinterStationRow(
        {
          id: "s-dapur",
          outlet_id: "o1",
          station_name: "Dapur",
          station_role: "kitchen",
          print_template: "compact",
          paper_size: "58mm",
          is_active: true,
          deleted_at: null,
        },
        outletMap
      ),
    ];

    assert.deepEqual(
      resolveStationsForSlipMode(stations, "both").map((s) => s.id),
      ["s-kasir", "s-dapur"]
    );
    assert.deepEqual(
      resolveStationsForSlipMode(stations, "customer").map((s) => s.id),
      ["s-kasir"]
    );
    assert.deepEqual(
      resolveStationsForSlipMode(stations, "kitchen").map((s) => s.id),
      ["s-dapur"]
    );
  });

  it("menentukan jeda backoff auto-reconnect, kandidat station terputus, dan filter station gagal cetak", () => {
    assert.deepEqual(
      [0, 1, 2, 3, -1].map((attempt) => resolveAutoReconnectDelayMs(attempt)),
      [...BLUETOOTH_AUTO_RECONNECT_DELAYS_MS, null, null]
    );

    const candidates = [
      {
        id: "st-kasir",
        stationName: "Kasir",
        btDeviceId: "dev-k",
        btDeviceName: "RPP02N_BLE",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "st-dapur",
        stationName: "Dapur",
        btDeviceId: null,
        btDeviceName: "RPP02N-E924",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "st-manual-off",
        stationName: "Bar",
        btDeviceId: "dev-b",
        btDeviceName: "RPP02N-BAR",
        isActive: true,
        deletedAt: null,
      },
      {
        id: "st-unpaired",
        stationName: "Cadangan",
        btDeviceId: null,
        btDeviceName: null,
        isActive: true,
        deletedAt: null,
      },
    ];

    const toReconnect = collectDisconnectedReconnectTargets({
      stations: candidates,
      stationStates: {
        "st-kasir": { status: "connected" },
        "st-dapur": { status: "disconnected" },
        "st-manual-off": { status: "disconnected" },
        "st-unpaired": { status: "disconnected" },
      },
      manualDisconnectedIds: new Set(["st-manual-off"]),
      savedLocalMetaByStationId: {},
      knownMemoryStationIds: new Set<string>(),
    });
    assert.deepEqual(
      toReconnect.map((s) => s.id),
      ["st-dapur"]
    );

    const failed = filterFailedStationTargets(candidates, [
      { stationId: "st-kasir", ok: true },
      { stationId: "st-dapur", ok: false },
    ]);
    assert.deepEqual(
      failed.map((s) => s.id),
      ["st-dapur"]
    );
  });

  it("menghormati paperSizeOverride 80mm untuk station 58mm dan memprioritaskan preferensi ukuran kertas dengan benar", () => {
    const stations = [
      mapPrinterStationRow(
        {
          id: "st-kasir-58",
          outlet_id: "out-1",
          station_name: "Kasir Depan",
          station_role: "cashier",
          print_template: "standard",
          paper_size: "58mm",
          bt_device_id: "dev-1",
          bt_device_name: "Thermal-1",
          is_active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          deleted_at: null,
        },
        new Map([["out-1", "Latte Space"]])
      ),
    ];

    const sampleReceipt: OrderReceiptDetail = {
      orderId: "ord-80",
      orderNo: "KSR-80MM-01",
      outletName: "Latte Space",
      outletAddress: "Boyolali",
      receiptFooter: "Terima kasih!",
      orderType: "dine_in",
      tableName: "Meja 1",
      status: "paid",
      cashierName: "Kasir",
      paymentMethod: "qris",
      subtotal: 20000,
      discount: 0,
      discountReason: null,
      serviceRate: null,
      serviceAmount: 0,
      taxRate: null,
      taxAmount: 0,
      priceIncludesTax: false,
      total: 20000,
      amountReceived: 20000,
      changeAmount: 0,
      isEntertain: false,
      entertainReason: null,
      createdAt: "2026-12-30T10:00:00Z",
      paidAt: "2026-12-30T10:01:00Z",
      cancelledAt: null,
      cancelReason: null,
      refund: null,
      items: [
        {
          id: "it-1",
          productId: "p-1",
          productName: "Latte",
          unitPrice: 20000,
          qty: 1,
          note: null,
          lineTotal: 20000,
        },
      ],
    };

    const overriddenJobs = buildStationPrintJobsForOrder({
      receipt: sampleReceipt,
      stations,
      trigger: "cashier_paid",
      paperSizeOverride: "80mm",
    });
    assert.equal(overriddenJobs.length, 1);
    const overriddenAscii = Buffer.from(overriddenJobs[0]!.bytes).toString("ascii");
    assert.ok(overriddenAscii.includes("-".repeat(48)));
    assert.ok(overriddenAscii.includes("=".repeat(48)));
    assert.ok(
      Buffer.from(overriddenJobs[0]!.bytes).includes(
        Buffer.from([0x1d, 0x57, 0x40, 0x02])
      )
    );

    const legacyPrefs = normalizeCashierPrintPreferences({
      autoPrintOnPaid: true,
      defaultPaperSize: "58mm",
    });
    assert.equal(legacyPrefs.paperSizeMode, "station");
    assert.equal(resolveAutoPrintPaperSizeOverride(legacyPrefs), undefined);

    const explicit80Prefs = normalizeCashierPrintPreferences({
      paperSizeMode: "80mm",
      defaultPaperSize: "80mm",
    });
    assert.equal(resolveAutoPrintPaperSizeOverride(explicit80Prefs), "80mm");
    assert.equal(
      resolvePreferredPaperSizeForStations({
        stations,
        prefs: explicit80Prefs,
      }),
      "80mm"
    );
    assert.equal(
      resolvePreferredPaperSizeForStations({
        stations: [{ ...stations[0]!, paperSize: "80mm" }],
        prefs: legacyPrefs,
      }),
      "80mm"
    );
  });
});
