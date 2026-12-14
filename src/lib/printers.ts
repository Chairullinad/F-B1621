import type {
  PrinterPaperSize,
  PrinterPrintTemplate,
  PrinterStationRole,
} from "./types/database.ts";

export interface PrinterStationView {
  id: string;
  outletId: string;
  outletName: string;
  stationName: string;
  stationRole: PrinterStationRole;
  printTemplate: PrinterPrintTemplate;
  paperSize: PrinterPaperSize;
  btDeviceId: string | null;
  btDeviceName: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export const PRINTER_STATION_ROLE_LABELS: Record<PrinterStationRole, string> = {
  cashier: "Kasir (Struk Pelanggan)",
  bar: "Bar (Daftar Menu Minuman)",
  checker: "Checker (Salinan Meja)",
  kitchen: "Dapur (Tiket Masak)",
};

export const PRINTER_STATION_ROLE_SHORT_LABELS: Record<
  PrinterStationRole,
  string
> = {
  cashier: "Kasir",
  bar: "Bar",
  checker: "Checker",
  kitchen: "Dapur",
};

export const PRINTER_TEMPLATE_LABELS: Record<PrinterPrintTemplate, string> = {
  standard: "Standar",
  compact: "Ringkas (Hemat Kertas)",
};

export const SUGGESTED_PRINTER_STATIONS: ReadonlyArray<{
  label: string;
  role: PrinterStationRole;
}> = [
  { label: "Dapur", role: "kitchen" },
  { label: "Bar", role: "bar" },
  { label: "Checker", role: "checker" },
  { label: "Kasir", role: "cashier" },
];

export type PrinterStationSearchField =
  | "stationName"
  | "printTemplate"
  | "outletName";

/**
 * Memetakan baris tabel `printer_stations` menjadi view terstruktur untuk UI & cetak.
 */
export function mapPrinterStationRow(
  row: Record<string, unknown>,
  outletNameMap: ReadonlyMap<string, string>
): PrinterStationView {
  const outletId = String(row.outlet_id ?? "");
  const rawRole = String(row.station_role ?? "cashier");
  const stationRole: PrinterStationRole =
    rawRole === "kitchen" || rawRole === "checker" || rawRole === "bar"
      ? rawRole
      : "cashier";
  const rawTemplate = String(row.print_template ?? "standard");
  const printTemplate: PrinterPrintTemplate =
    rawTemplate === "compact" ? "compact" : "standard";
  const paperSize: PrinterPaperSize =
    String(row.paper_size ?? "58mm") === "80mm" ? "80mm" : "58mm";

  return {
    id: String(row.id),
    outletId,
    outletName: outletNameMap.get(outletId) ?? "Outlet",
    stationName: String(row.station_name ?? "Printer"),
    stationRole,
    printTemplate,
    paperSize,
    btDeviceId:
      typeof row.bt_device_id === "string" && row.bt_device_id.trim().length > 0
        ? row.bt_device_id.trim()
        : null,
    btDeviceName:
      typeof row.bt_device_name === "string" &&
      row.bt_device_name.trim().length > 0
        ? row.bt_device_name.trim()
        : null,
    isActive: Boolean(row.is_active ?? true),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
    deletedAt:
      typeof row.deleted_at === "string" && row.deleted_at.length > 0
        ? row.deleted_at
        : null,
  };
}

/**
 * Menebak peran station printer secara otomatis dari nama station yang diketik user.
 */
export function inferStationRoleFromName(name: string): PrinterStationRole {
  const lower = name.trim().toLowerCase();
  if (lower.includes("bar") || lower.includes("minum") || lower.includes("beverage")) {
    return "bar";
  }
  if (
    lower.includes("dapur") ||
    lower.includes("kitchen") ||
    lower.includes("belakang")
  ) {
    return "kitchen";
  }
  if (lower.includes("checker") || lower.includes("cek")) {
    return "checker";
  }
  return "cashier";
}

/**
 * Menyaring daftar printer berdasarkan kata kunci, kolom filter, dan status arsip.
 */
export function filterPrinterStations(
  stations: ReadonlyArray<PrinterStationView>,
  params: {
    query?: string;
    searchBy?: PrinterStationSearchField;
    showArchived?: boolean;
  }
): PrinterStationView[] {
  const showArchived = Boolean(params.showArchived);
  const query = (params.query ?? "").trim().toLowerCase();
  const searchBy: PrinterStationSearchField = params.searchBy ?? "stationName";

  return stations.filter((station) => {
    const isArchived = station.deletedAt !== null;
    if (showArchived ? !isArchived : isArchived) {
      return false;
    }

    if (!query) {
      return true;
    }

    const fieldValue =
      searchBy === "printTemplate"
        ? `${PRINTER_TEMPLATE_LABELS[station.printTemplate]} ${station.paperSize}`
        : searchBy === "outletName"
          ? station.outletName
          : `${station.stationName} ${PRINTER_STATION_ROLE_SHORT_LABELS[station.stationRole]} ${station.btDeviceName ?? ""}`;

    return fieldValue.toLowerCase().includes(query);
  });
}

/**
 * Menghasilkan contoh baris preview nota untuk panel kanan Pengaturan Printer.
 */
export function buildSamplePrinterPreviewLines(params: {
  stationName: string;
  stationRole: PrinterStationRole;
  printTemplate: PrinterPrintTemplate;
  outletName: string;
  paperSize: PrinterPaperSize;
}): string[] {
  const divider = params.paperSize === "80mm" ? "--------------------------------" : "------------------------";
  const headerName = params.stationName.trim() || PRINTER_STATION_ROLE_SHORT_LABELS[params.stationRole];
  const outletLabel = (params.outletName.trim() || "1621 GROUP").toUpperCase();

  if (params.stationRole === "cashier") {
    const lines = [
      divider,
      outletLabel,
      `Station: ${headerName} (${PRINTER_TEMPLATE_LABELS[params.printTemplate]})`,
      divider,
      "No. Order : #20261201-0001",
      "Meja      : Meja 5 (Dine-in)",
      "Bayar     : TUNAI",
      divider,
      "2 Ayam Bakar Madu    Rp 84.000",
    ];
    if (params.printTemplate === "standard") {
      lines.push("  * Pedas sedang, sambal pisah");
    }
    lines.push("1 Nasi Putih         Rp 10.000");
    lines.push(divider);
    lines.push("TOTAL                Rp 94.000");
    if (params.printTemplate === "standard") {
      lines.push("Terima kasih atas kunjungan Anda!");
    }
    lines.push(divider);
    return lines;
  }

  const title =
    params.stationRole === "checker"
      ? `CHECKER - ${headerName.toUpperCase()}`
      : params.stationRole === "bar"
        ? `BAR - ${headerName.toUpperCase()}`
        : headerName.toUpperCase();

  const lines = [divider, title, outletLabel];
  if (params.printTemplate === "standard") {
    lines.push("Meja 5  •  #20261201-0001");
  }
  lines.push(divider);
  lines.push("2 Ayam");
  if (params.printTemplate === "standard") {
    lines.push("  * Pedas sedang");
  }
  lines.push("1 Nasi");
  lines.push(divider);
  return lines;
}

/**
 * Memilih perangkat Bluetooth Web Bluetooth yang cocok untuk sebuah station:
 * 1) Utamakan kecocokan `deviceId` lokal / database.
 * 2) Jika jatuh ke kecocokan nama dan ada >=2 printer model bernama sama,
 *    prioritaskan perangkat yang belum diklaim oleh station lain.
 */
export function selectMatchingPermittedBluetoothDevice<
  T extends { id: string; name?: string | null },
>(
  permittedDevices: ReadonlyArray<T>,
  target: {
    btDeviceId?: string | null;
    btDeviceName?: string | null;
    localMeta?: { deviceId: string; deviceName: string } | null;
    claimedDeviceIds?: ReadonlySet<string>;
  }
): T | undefined {
  const candidateIds = [target.localMeta?.deviceId, target.btDeviceId].filter(
    (v): v is string => typeof v === "string" && v.length > 0
  );

  for (const id of candidateIds) {
    const foundById = permittedDevices.find((d) => d.id === id);
    if (foundById) return foundById;
  }

  const candidateName = (
    target.btDeviceName ??
    target.localMeta?.deviceName ??
    ""
  )
    .trim()
    .toLowerCase();

  if (candidateName) {
    const matchedByName = permittedDevices.filter(
      (d) => (d.name ?? "").trim().toLowerCase() === candidateName
    );
    if (matchedByName.length === 1) {
      return matchedByName[0];
    }
    if (matchedByName.length > 1) {
      const unclaimed = target.claimedDeviceIds
        ? matchedByName.filter((d) => !target.claimedDeviceIds!.has(d.id))
        : matchedByName;
      return unclaimed[0] ?? matchedByName[0];
    }
  }

  return undefined;
}

/**
 * Menentukan daftar station aktif tujuan cetak berdasarkan mode slip terpilih
 * pada dialog cetak kasir.
 */
export function resolveStationsForSlipMode(
  stations: ReadonlyArray<PrinterStationView>,
  mode: "both" | "customer" | "kitchen" | "bar" | "checker"
): PrinterStationView[] {
  const active = stations.filter((s) => s.deletedAt === null && s.isActive);
  if (active.length === 0) return [];

  if (mode === "customer") {
    const cashiers = active.filter((s) => s.stationRole === "cashier");
    return cashiers.length > 0 ? cashiers : active;
  }

  if (mode === "kitchen" || mode === "bar" || mode === "checker") {
    const nonCashiers = active.filter((s) => s.stationRole !== "cashier");
    return nonCashiers.length > 0 ? nonCashiers : active;
  }

  return active;
}

export const BLUETOOTH_AUTO_RECONNECT_DELAYS_MS = [800, 2500, 5000] as const;

/**
 * Menghitung jeda percobaan ulang auto-reconnect Bluetooth saat koneksi terputus
 * mendadak (`attempt` dimulai dari 0), atau `null` jika batas percobaan awal tercapai.
 */
export function resolveAutoReconnectDelayMs(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 0) return null;
  return BLUETOOTH_AUTO_RECONNECT_DELAYS_MS[attempt] ?? null;
}

export interface ReconnectTargetCandidate {
  id: string;
  stationName?: string;
  btDeviceId?: string | null;
  btDeviceName?: string | null;
  isActive: boolean;
  deletedAt: string | null;
}

/**
 * Menyaring daftar station aktif yang sedang terputus agar loop penjaga berkala hanya
 * mencoba menyambungkan ulang printer yang memang memiliki target perangkat tersimpan
 * dan tidak sedang diputus secara manual oleh staf.
 */
export function collectDisconnectedReconnectTargets<
  T extends ReconnectTargetCandidate,
>(params: {
  stations: ReadonlyArray<T>;
  stationStates: Record<string, { status: string } | undefined>;
  manualDisconnectedIds: ReadonlySet<string>;
  savedLocalMetaByStationId?: Record<string, unknown>;
  knownMemoryStationIds?: ReadonlySet<string>;
}): T[] {
  return params.stations.filter((station) => {
    if (station.deletedAt !== null || !station.isActive) return false;
    if (params.manualDisconnectedIds.has(station.id)) return false;

    const currentStatus = params.stationStates[station.id]?.status;
    if (currentStatus === "connected" || currentStatus === "connecting" || currentStatus === "printing") {
      return false;
    }

    const hasLocalMeta = Boolean(params.savedLocalMetaByStationId?.[station.id]);
    const hasMemoryHandle = Boolean(params.knownMemoryStationIds?.has(station.id));
    return Boolean(
      station.btDeviceId || station.btDeviceName || hasLocalMeta || hasMemoryHandle
    );
  });
}

/**
 * Memilih station yang gagal tercetak dari hasil `printOrderToStations`
 * untuk tombol pemulihan cepat 1-ketukan.
 */
export function filterFailedStationTargets<T extends { id: string }>(
  stations: ReadonlyArray<T>,
  outcomes: ReadonlyArray<{ stationId: string; ok: boolean }>
): T[] {
  const failedIds = new Set(
    outcomes.filter((o) => !o.ok).map((o) => o.stationId)
  );
  if (failedIds.size === 0) return [];
  return stations.filter((s) => failedIds.has(s.id));
}
