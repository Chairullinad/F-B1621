import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSamplePrinterPreviewLines,
  filterPrinterStations,
  inferStationRoleFromName,
  mapPrinterStationRow,
} from "../printers.ts";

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
    assert.equal(inferStationRoleFromName("Bar Minuman"), "kitchen");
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
});
