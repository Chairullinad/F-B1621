"use client";

import { encodeEscPosBytesToBase64 } from "./escpos";

interface BluetoothCharacteristicPropertiesLike {
  write?: boolean;
  writeWithoutResponse?: boolean;
}

interface BluetoothRemoteGATTCharacteristicLike {
  uuid: string;
  properties?: BluetoothCharacteristicPropertiesLike;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BluetoothRemoteGATTServiceLike {
  uuid: string;
  getCharacteristics: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

interface BluetoothRemoteGATTServerLike {
  connected: boolean;
  connect: () => Promise<BluetoothRemoteGATTServerLike>;
  disconnect: () => void;
  getPrimaryServices?: () => Promise<BluetoothRemoteGATTServiceLike[]>;
  getPrimaryService: (service: string) => Promise<BluetoothRemoteGATTServiceLike>;
}

interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: BluetoothRemoteGATTServerLike;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorBluetoothLike {
  requestDevice: (options: {
    acceptAllDevices?: boolean;
    filters?: Array<{ services: string[] }>;
    optionalServices?: string[];
  }) => Promise<BluetoothDeviceLike>;
  getDevices?: () => Promise<BluetoothDeviceLike[]>;
}

export interface BluetoothPrinterState {
  status: "disconnected" | "connecting" | "connected" | "printing";
  deviceId: string | null;
  deviceName: string | null;
}

export interface BluetoothPrintCapabilities {
  webBluetoothSupported: boolean;
  isSecureContext: boolean;
  isAndroid: boolean;
  isIos: boolean;
}

export interface StationReconnectTarget {
  stationId: string;
  btDeviceId?: string | null;
  btDeviceName?: string | null;
}

export interface StationPrintJob {
  stationId: string;
  stationName: string;
  btDeviceId?: string | null;
  btDeviceName?: string | null;
  bytes: Uint8Array;
}

export interface StationPrintOutcome {
  stationId: string;
  stationName: string;
  ok: boolean;
  deviceName?: string;
  error?: string;
}

export interface MultiStationPrintResult {
  outcomes: StationPrintOutcome[];
  successCount: number;
  failureCount: number;
}

const KNOWN_THERMAL_SERVICE_UUIDS: string[] = [
  "000018f0-0000-1000-8000-00805f9b34fb", // POS thermal BLE standar (RPP02N, Xprinter, Goojprt, Panda, Blueprint)
  "49535343-fe7d-4ae5-8fa9-9fafd205e455", // ISSC / Microchip transparent UART (Eppos, portable thermal)
  "6e400001-b5a3-f393-e0a9-e50e24dcca9e", // Nordic UART Service (NUS)
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2", // Custom serial printer BLE
  "0000ff00-0000-1000-8000-00805f9b34fb", // Generic serial printer FF00
  "0000ff10-0000-1000-8000-00805f9b34fb", // Generic serial printer FF10
  "0000fff0-0000-1000-8000-00805f9b34fb", // Generic serial printer FFF0 (iWare / mini thermal)
  "0000ffe0-0000-1000-8000-00805f9b34fb", // HM-10 / JDY serial BLE
  "0000fee0-0000-1000-8000-00805f9b34fb", // FEE0 serial variant
  "0000fee7-0000-1000-8000-00805f9b34fb", // FEE7 thermal BLE variant
  "0000ae30-0000-1000-8000-00805f9b34fb", // AE30 thermal BLE variant
  "0000af30-0000-1000-8000-00805f9b34fb", // AF30 thermal BLE variant
];

const PREFERRED_WRITE_CHAR_UUIDS = new Set<string>([
  "00002af1-0000-1000-8000-00805f9b34fb",
  "49535343-8841-43f4-a8d4-ecbe34729bb3",
  "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
  "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f",
  "0000ff02-0000-1000-8000-00805f9b34fb",
  "0000fff2-0000-1000-8000-00805f9b34fb",
  "0000fff1-0000-1000-8000-00805f9b34fb",
  "0000ffe1-0000-1000-8000-00805f9b34fb",
  "0000ae01-0000-1000-8000-00805f9b34fb",
]);

const DEFAULT_STATION_SLOT = "__default__";
const PRINTER_STORAGE_KEY = "1621_bt_printer_meta";
const STATION_STORAGE_KEY = "1621_bt_station_devices_v1";

const DISCONNECTED_STATE: BluetoothPrinterState = {
  status: "disconnected",
  deviceId: null,
  deviceName: null,
};

interface ActivePrinterConnection {
  device: BluetoothDeviceLike;
  characteristic: BluetoothRemoteGATTCharacteristicLike;
  deviceName: string;
}

const stationConnections = new Map<string, ActivePrinterConnection>();
const stationStates = new Map<string, BluetoothPrinterState>();

const defaultStateListeners = new Set<(state: BluetoothPrinterState) => void>();
const multiStateListeners = new Set<
  (states: Record<string, BluetoothPrinterState>) => void
>();

function snapshotStationStates(): Record<string, BluetoothPrinterState> {
  const result: Record<string, BluetoothPrinterState> = {};
  for (const [key, value] of stationStates.entries()) {
    result[key] = value;
  }
  return result;
}

function notifyStationState(stationId: string, next: BluetoothPrinterState) {
  stationStates.set(stationId, next);
  if (stationId === DEFAULT_STATION_SLOT) {
    for (const listener of defaultStateListeners) {
      listener(next);
    }
  }
  const all = snapshotStationStates();
  for (const listener of multiStateListeners) {
    listener(all);
  }
}

function getNavigatorBluetooth(): NavigatorBluetoothLike | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & { bluetooth?: NavigatorBluetoothLike };
  return nav.bluetooth ?? null;
}

export function getBluetoothPrintCapabilities(): BluetoothPrintCapabilities {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      webBluetoothSupported: false,
      isSecureContext: false,
      isAndroid: false,
      isIos: false,
    };
  }

  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);

  return {
    webBluetoothSupported: getNavigatorBluetooth() !== null,
    isSecureContext: Boolean(window.isSecureContext),
    isAndroid,
    isIos,
  };
}

export function getStationPrinterState(stationId: string): BluetoothPrinterState {
  return stationStates.get(stationId) ?? DISCONNECTED_STATE;
}

export function getAllStationPrinterStates(): Record<string, BluetoothPrinterState> {
  return snapshotStationStates();
}

export function subscribeAllStationPrinterStates(
  listener: (states: Record<string, BluetoothPrinterState>) => void
): () => void {
  multiStateListeners.add(listener);
  listener(snapshotStationStates());
  return () => {
    multiStateListeners.delete(listener);
  };
}

export function getBluetoothPrinterState(): BluetoothPrinterState {
  return getStationPrinterState(DEFAULT_STATION_SLOT);
}

export function subscribeBluetoothPrinterState(
  listener: (state: BluetoothPrinterState) => void
): () => void {
  defaultStateListeners.add(listener);
  listener(getStationPrinterState(DEFAULT_STATION_SLOT));
  return () => {
    defaultStateListeners.delete(listener);
  };
}

function loadStationRegistryMap(): Record<
  string,
  { deviceId: string; deviceName: string }
> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<
      string,
      { deviceId?: unknown; deviceName?: unknown }
    >;
    const clean: Record<string, { deviceId: string; deviceName: string }> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v.deviceId === "string" &&
        typeof v.deviceName === "string"
      ) {
        clean[k] = { deviceId: v.deviceId, deviceName: v.deviceName };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveStationPrinterMeta(
  stationId: string,
  deviceId: string,
  deviceName: string
) {
  if (typeof window === "undefined") return;
  try {
    if (stationId === DEFAULT_STATION_SLOT) {
      window.localStorage.setItem(
        PRINTER_STORAGE_KEY,
        JSON.stringify({ deviceId, deviceName })
      );
      return;
    }
    const existing = loadStationRegistryMap();
    existing[stationId] = { deviceId, deviceName };
    window.localStorage.setItem(STATION_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Abaikan jika storage terbatas
  }
}

export function loadSavedStationPrinterMeta(
  stationId: string
): { deviceId: string; deviceName: string } | null {
  if (typeof window === "undefined") return null;
  if (stationId === DEFAULT_STATION_SLOT) {
    try {
      const raw = window.localStorage.getItem(PRINTER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { deviceId?: unknown; deviceName?: unknown };
      if (
        typeof parsed.deviceId === "string" &&
        typeof parsed.deviceName === "string"
      ) {
        return { deviceId: parsed.deviceId, deviceName: parsed.deviceName };
      }
      return null;
    } catch {
      return null;
    }
  }

  return loadStationRegistryMap()[stationId] ?? null;
}

async function resolveWritableCharacteristic(
  server: BluetoothRemoteGATTServerLike
): Promise<BluetoothRemoteGATTCharacteristicLike> {
  const discoveredServices: BluetoothRemoteGATTServiceLike[] = [];

  if (typeof server.getPrimaryServices === "function") {
    try {
      const allServices = await server.getPrimaryServices();
      discoveredServices.push(...allServices);
    } catch {
      // Lanjut probe service UUID dikenal
    }
  }

  if (discoveredServices.length === 0) {
    for (const serviceUuid of KNOWN_THERMAL_SERVICE_UUIDS) {
      try {
        const service = await server.getPrimaryService(serviceUuid);
        discoveredServices.push(service);
      } catch {
        // Service UUID ini tidak ada di printer
      }
    }
  }

  let fallbackChar: BluetoothRemoteGATTCharacteristicLike | null = null;

  for (const service of discoveredServices) {
    try {
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        const canWrite = Boolean(
          ch.properties?.writeWithoutResponse || ch.properties?.write
        );
        if (!canWrite) continue;

        if (PREFERRED_WRITE_CHAR_UUIDS.has(ch.uuid.toLowerCase())) {
          return ch;
        }
        if (!fallbackChar) {
          fallbackChar = ch;
        }
      }
    } catch {
      // Lanjut ke service berikutnya
    }
  }

  if (fallbackChar) {
    return fallbackChar;
  }

  throw new Error(
    "Printer terhubung, tetapi layanan cetak GATT (BLE) tidak ditemukan. Jika ini printer Bluetooth Classic (SPP), gunakan tombol Cetak via RawBT (Android) atau Cetak Browser."
  );
}

async function attachStationDeviceConnection(
  stationId: string,
  device: BluetoothDeviceLike
): Promise<ActivePrinterConnection> {
  if (!device.gatt) {
    throw new Error("Perangkat Bluetooth ini tidak mendukung koneksi GATT BLE.");
  }

  const server = device.gatt.connected
    ? device.gatt
    : await device.gatt.connect();
  const characteristic = await resolveWritableCharacteristic(server);
  const deviceName = device.name?.trim() || "Printer Thermal Bluetooth";

  const onDisconnect = () => {
    const active = stationConnections.get(stationId);
    if (active?.device.id === device.id) {
      stationConnections.delete(stationId);
      notifyStationState(stationId, DISCONNECTED_STATE);
    }
    device.removeEventListener?.("gattserverdisconnected", onDisconnect);
  };

  device.addEventListener?.("gattserverdisconnected", onDisconnect);

  const connection: ActivePrinterConnection = {
    device,
    characteristic,
    deviceName,
  };
  stationConnections.set(stationId, connection);
  saveStationPrinterMeta(stationId, device.id, deviceName);

  notifyStationState(stationId, {
    status: "connected",
    deviceId: device.id,
    deviceName,
  });

  return connection;
}

function ensureBluetoothAvailable(): NavigatorBluetoothLike {
  const capabilities = getBluetoothPrintCapabilities();
  if (!capabilities.isSecureContext) {
    throw new Error(
      "Web Bluetooth hanya berjalan di HTTPS atau localhost. Buka aplikasi lewat HTTPS atau gunakan RawBT / Cetak Browser."
    );
  }

  const bt = getNavigatorBluetooth();
  if (!bt) {
    if (capabilities.isIos) {
      throw new Error(
        "Safari iOS tidak mendukung Web Bluetooth secara langsung. Gunakan Cetak Browser / AirPrint atau buka lewat browser Bluefy di iOS."
      );
    }
    throw new Error(
      "Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome / Microsoft Edge di Android atau Desktop, atau gunakan RawBT di Android."
    );
  }
  return bt;
}

function findMatchingPermittedDevice(
  permittedDevices: ReadonlyArray<BluetoothDeviceLike>,
  target: { btDeviceId?: string | null; btDeviceName?: string | null; localMeta?: { deviceId: string; deviceName: string } | null }
): BluetoothDeviceLike | undefined {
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
  }

  return undefined;
}

/**
 * Mencoba menyambungkan ulang beberapa station printer yang sudah pernah dipasangkan di browser ini.
 */
export async function tryReconnectStationPrinters(
  targets: ReadonlyArray<StationReconnectTarget>
): Promise<Record<string, BluetoothPrinterState>> {
  const bt = getNavigatorBluetooth();
  if (!bt || typeof bt.getDevices !== "function") {
    return snapshotStationStates();
  }

  let permittedDevices: BluetoothDeviceLike[] = [];
  try {
    permittedDevices = await bt.getDevices();
  } catch {
    return snapshotStationStates();
  }

  for (const target of targets) {
    const existing = stationConnections.get(target.stationId);
    if (existing?.device.gatt?.connected) {
      notifyStationState(target.stationId, {
        status: "connected",
        deviceId: existing.device.id,
        deviceName: existing.deviceName,
      });
      continue;
    }

    const localMeta = loadSavedStationPrinterMeta(target.stationId);
    const matched = findMatchingPermittedDevice(permittedDevices, {
      btDeviceId: target.btDeviceId,
      btDeviceName: target.btDeviceName,
      localMeta,
    });

    if (!matched) continue;

    notifyStationState(target.stationId, {
      status: "connecting",
      deviceId: matched.id,
      deviceName: matched.name?.trim() || target.btDeviceName || localMeta?.deviceName || "Printer",
    });

    try {
      await attachStationDeviceConnection(target.stationId, matched);
    } catch {
      notifyStationState(target.stationId, DISCONNECTED_STATE);
    }
  }

  return snapshotStationStates();
}

/**
 * Mencoba menyambungkan ulang printer Bluetooth tunggal (kompatibilitas Tutupan Shift / fallback).
 */
export async function tryReconnectSavedBluetoothPrinter(): Promise<BluetoothPrinterState> {
  await tryReconnectStationPrinters([{ stationId: DEFAULT_STATION_SLOT }]);
  return getStationPrinterState(DEFAULT_STATION_SLOT);
}

/**
 * Membuka dialog pairing Web Bluetooth dan mengikat perangkat ke slot `stationId` tertentu.
 */
export async function connectBluetoothPrinterForStation(
  stationId: string
): Promise<BluetoothPrinterState> {
  const bt = ensureBluetoothAvailable();
  const prevState = getStationPrinterState(stationId);

  notifyStationState(stationId, {
    status: "connecting",
    deviceId: prevState.deviceId,
    deviceName: prevState.deviceName,
  });

  try {
    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: KNOWN_THERMAL_SERVICE_UUIDS,
    });
    await attachStationDeviceConnection(stationId, device);
    return getStationPrinterState(stationId);
  } catch (err) {
    const active = stationConnections.get(stationId);
    notifyStationState(
      stationId,
      active
        ? {
            status: "connected",
            deviceId: active.device.id,
            deviceName: active.deviceName,
          }
        : DISCONNECTED_STATE
    );

    if (err instanceof Error && err.name === "NotFoundError") {
      throw new Error("Pemilihan printer Bluetooth dibatalkan.");
    }
    throw err instanceof Error
      ? err
      : new Error("Gagal menghubungkan ke printer Bluetooth.");
  }
}

/**
 * Membuka dialog pairing Web Bluetooth untuk printer default.
 */
export async function connectBluetoothPrinter(): Promise<BluetoothPrinterState> {
  return connectBluetoothPrinterForStation(DEFAULT_STATION_SLOT);
}

export function disconnectBluetoothPrinterForStation(stationId: string): void {
  const targetConn = stationConnections.get(stationId);
  if (!targetConn) {
    notifyStationState(stationId, DISCONNECTED_STATE);
    return;
  }

  const deviceId = targetConn.device.id;
  stationConnections.delete(stationId);
  notifyStationState(stationId, DISCONNECTED_STATE);

  // Putus GATT fisik hanya jika tidak ada station lain yang memakai device fisik yang sama
  const stillUsedElsewhere = Array.from(stationConnections.values()).some(
    (conn) => conn.device.id === deviceId
  );
  if (!stillUsedElsewhere && targetConn.device.gatt?.connected) {
    targetConn.device.gatt.disconnect();
  }
}

export function disconnectBluetoothPrinter(): void {
  disconnectBluetoothPrinterForStation(DEFAULT_STATION_SLOT);
}

/**
 * Memindahkan koneksi Bluetooth & metadata lokal dari slot sementara (mis. saat Tambah Printer)
 * ke ID station permanen yang baru disimpan di database.
 */
export function promoteStationConnectionSlot(
  fromSlotId: string,
  toStationId: string
): void {
  if (!fromSlotId || !toStationId || fromSlotId === toStationId) return;
  const conn = stationConnections.get(fromSlotId);
  const meta = loadSavedStationPrinterMeta(fromSlotId);

  if (conn) {
    stationConnections.set(toStationId, conn);
    stationConnections.delete(fromSlotId);
    saveStationPrinterMeta(toStationId, conn.device.id, conn.deviceName);
    notifyStationState(toStationId, {
      status: "connected",
      deviceId: conn.device.id,
      deviceName: conn.deviceName,
    });
    notifyStationState(fromSlotId, DISCONNECTED_STATE);
  } else if (meta) {
    saveStationPrinterMeta(toStationId, meta.deviceId, meta.deviceName);
  }
}

async function writeChunk(
  characteristic: BluetoothRemoteGATTCharacteristicLike,
  chunk: Uint8Array
): Promise<void> {
  const payload = chunk.slice().buffer;
  if (
    characteristic.properties?.writeWithoutResponse &&
    typeof characteristic.writeValueWithoutResponse === "function"
  ) {
    await characteristic.writeValueWithoutResponse(payload);
    return;
  }
  if (typeof characteristic.writeValueWithResponse === "function") {
    await characteristic.writeValueWithResponse(payload);
    return;
  }
  if (typeof characteristic.writeValue === "function") {
    await characteristic.writeValue(payload);
    return;
  }
  throw new Error("Karakteristik GATT printer tidak mendukung operasi tulis.");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function sendChunkedPayload(
  characteristic: BluetoothRemoteGATTCharacteristicLike,
  bytes: Uint8Array,
  chunkSize: number
): Promise<void> {
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    await writeChunk(characteristic, chunk);
    await delay(18);
  }
}

/**
 * Mengirim payload ESC/POS ke station printer tertentu.
 */
export async function printEscPosForStation(
  stationId: string,
  bytes: Uint8Array,
  options?: {
    promptIfDisconnected?: boolean;
    btDeviceId?: string | null;
    btDeviceName?: string | null;
  }
): Promise<{ deviceName: string }> {
  let connection = stationConnections.get(stationId);

  if (!connection) {
    await tryReconnectStationPrinters([
      {
        stationId,
        btDeviceId: options?.btDeviceId,
        btDeviceName: options?.btDeviceName,
      },
    ]);
    connection = stationConnections.get(stationId);
  }

  if (!connection && options?.promptIfDisconnected !== false) {
    await connectBluetoothPrinterForStation(stationId);
    connection = stationConnections.get(stationId);
  }

  if (!connection) {
    throw new Error(
      "Printer Bluetooth belum terhubung di perangkat ini. Klik Hubungkan Bluetooth terlebih dahulu."
    );
  }

  if (connection.device.gatt && !connection.device.gatt.connected) {
    connection = await attachStationDeviceConnection(stationId, connection.device);
  }

  notifyStationState(stationId, {
    status: "printing",
    deviceId: connection.device.id,
    deviceName: connection.deviceName,
  });

  try {
    try {
      await sendChunkedPayload(connection.characteristic, bytes, 96);
    } catch {
      // Fallback aman untuk printer BLE dengan MTU default 20 byte
      await sendChunkedPayload(connection.characteristic, bytes, 20);
    }

    return { deviceName: connection.deviceName };
  } finally {
    const active = stationConnections.get(stationId);
    if (active) {
      notifyStationState(stationId, {
        status: "connected",
        deviceId: active.device.id,
        deviceName: active.deviceName,
      });
    } else {
      notifyStationState(stationId, DISCONNECTED_STATE);
    }
  }
}

/**
 * Mengirim payload ESC/POS ke beberapa station printer (mis. Kasir + Dapur) dalam 1 aksi klik.
 */
export async function printOrderToStations(
  jobs: ReadonlyArray<StationPrintJob>
): Promise<MultiStationPrintResult> {
  if (jobs.length === 0) {
    return { outcomes: [], successCount: 0, failureCount: 0 };
  }

  await tryReconnectStationPrinters(
    jobs.map((job) => ({
      stationId: job.stationId,
      btDeviceId: job.btDeviceId,
      btDeviceName: job.btDeviceName,
    }))
  );

  const outcomes: StationPrintOutcome[] = [];
  for (const job of jobs) {
    try {
      // Bila hanya ada 1 station yang belum terhubung saat klik manual,
      // izinkan popup pilih Bluetooth; bila >=2 station, hanya gunakan station terpasang agar loop tidak terblokir.
      const res = await printEscPosForStation(job.stationId, job.bytes, {
        promptIfDisconnected: jobs.length === 1,
        btDeviceId: job.btDeviceId,
        btDeviceName: job.btDeviceName,
      });
      outcomes.push({
        stationId: job.stationId,
        stationName: job.stationName,
        ok: true,
        deviceName: res.deviceName,
      });
    } catch (err) {
      outcomes.push({
        stationId: job.stationId,
        stationName: job.stationName,
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : `Gagal mencetak ke ${job.stationName}.`,
      });
    }
  }

  return {
    outcomes,
    successCount: outcomes.filter((o) => o.ok).length,
    failureCount: outcomes.filter((o) => !o.ok).length,
  };
}

/**
 * Mengirim payload ESC/POS ke printer Bluetooth default (kompatibilitas Tutupan Shift / mode tunggal).
 */
export async function printEscPosOverBluetooth(
  bytes: Uint8Array
): Promise<{ deviceName: string }> {
  return printEscPosForStation(DEFAULT_STATION_SLOT, bytes, {
    promptIfDisconnected: true,
  });
}

/**
 * Membangun URI intent RawBT untuk printer Bluetooth Classic (SPP) di Android.
 */
export function buildRawBtPrintUrl(bytes: Uint8Array): string {
  return `rawbt:base64,${encodeEscPosBytesToBase64(bytes)}`;
}

/**
 * Memicu cetak melalui aplikasi RawBT di Android (untuk printer Bluetooth Classic SPP).
 */
export function triggerRawBtPrint(bytes: Uint8Array): void {
  if (typeof window === "undefined") return;
  const url = buildRawBtPrintUrl(bytes);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
