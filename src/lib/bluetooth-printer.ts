"use client";

import { encodeEscPosBytesToBase64 } from "./escpos";
import { selectMatchingPermittedBluetoothDevice } from "./printers";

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
  watchAdvertisements?: (options?: { signal?: AbortSignal }) => Promise<void>;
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
  supportsGetDevices: boolean;
  isSecureContext: boolean;
  isAndroid: boolean;
  isIos: boolean;
}

export interface ReconnectStationsReport {
  states: Record<string, BluetoothPrinterState>;
  connectedCount: number;
  savedTargetCount: number;
  permittedDeviceCount: number;
  browserSupportsGetDevices: boolean;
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
const stationDevices = new Map<string, BluetoothDeviceLike>();
const knownDevicesById = new Map<string, BluetoothDeviceLike>();
const manualDisconnectedStations = new Set<string>();
const disconnectListenerCleanupByDeviceId = new Map<string, () => void>();
const stationStates = new Map<string, BluetoothPrinterState>();

let lastActivePhysicalDeviceId: string | null = null;
let gattOperationQueue: Promise<unknown> = Promise.resolve();

const defaultStateListeners = new Set<(state: BluetoothPrinterState) => void>();
const multiStateListeners = new Set<
  (states: Record<string, BluetoothPrinterState>) => void
>();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Antrean serial global untuk seluruh operasi Web Bluetooth GATT
 * agar printer Depan dan Belakang tidak saling berebut kanal GATT saat bergantian.
 */
function enqueueBluetoothOperation<T>(task: () => Promise<T>): Promise<T> {
  const run = gattOperationQueue.then(task, task);
  gattOperationQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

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
      supportsGetDevices: false,
      isSecureContext: false,
      isAndroid: false,
      isIos: false,
    };
  }

  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const bt = getNavigatorBluetooth();

  return {
    webBluetoothSupported: bt !== null,
    supportsGetDevices: Boolean(bt && typeof bt.getDevices === "function"),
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

function registerDeviceDisconnectListener(device: BluetoothDeviceLike): void {
  if (disconnectListenerCleanupByDeviceId.has(device.id)) {
    return;
  }

  const onDisconnect = () => {
    for (const [slotId, activeConn] of stationConnections.entries()) {
      if (activeConn.device.id === device.id) {
        stationConnections.delete(slotId);
        // Pertahankan info deviceId/deviceName untuk reconnect otomatis berikutnya
        notifyStationState(slotId, {
          status: "disconnected",
          deviceId: device.id,
          deviceName: activeConn.deviceName,
        });
      }
    }
  };

  device.addEventListener?.("gattserverdisconnected", onDisconnect);
  disconnectListenerCleanupByDeviceId.set(device.id, () => {
    device.removeEventListener?.("gattserverdisconnected", onDisconnect);
    disconnectListenerCleanupByDeviceId.delete(device.id);
  });
}

async function connectGattWithRetry(
  device: BluetoothDeviceLike,
  maxAttempts = 2
): Promise<BluetoothRemoteGATTServerLike> {
  if (!device.gatt) {
    throw new Error("Perangkat Bluetooth ini tidak mendukung koneksi GATT BLE.");
  }

  if (device.gatt.connected) {
    return device.gatt;
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const server = await device.gatt.connect();
      return server;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await delay(attempt === 1 ? 260 : 600);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gagal menyambungkan kembali ke printer Bluetooth.");
}

async function attachStationDeviceConnection(
  stationId: string,
  device: BluetoothDeviceLike
): Promise<ActivePrinterConnection> {
  if (!device.gatt) {
    throw new Error("Perangkat Bluetooth ini tidak mendukung koneksi GATT BLE.");
  }

  // Jika sudah ada station lain yang tersambung aktif ke device fisik yang sama, gunakan koneksi GATT tersebut
  for (const active of stationConnections.values()) {
    if (active.device.id === device.id && active.device.gatt?.connected) {
      const sharedConn: ActivePrinterConnection = {
        device: active.device,
        characteristic: active.characteristic,
        deviceName: active.deviceName,
      };
      stationConnections.set(stationId, sharedConn);
      stationDevices.set(stationId, active.device);
      knownDevicesById.set(device.id, active.device);
      manualDisconnectedStations.delete(stationId);
      saveStationPrinterMeta(stationId, device.id, sharedConn.deviceName);
      notifyStationState(stationId, {
        status: "connected",
        deviceId: device.id,
        deviceName: sharedConn.deviceName,
      });
      return sharedConn;
    }
  }

  let server: BluetoothRemoteGATTServerLike;
  try {
    server = await connectGattWithRetry(device, 2);
  } catch (initialErr) {
    // Sebagian tablet Android / chip BLE hanya stabil 1 koneksi GATT aktif sekaligus.
    // Jika gagal membuka GATT ke printer ini sementara printer fisik lain masih memegang GATT,
    // bebaskan GATT printer lain yang sedang idle lalu coba sambungkan ulang sekali lagi.
    const otherActivePhysical = Array.from(stationConnections.values()).filter(
      (conn) => conn.device.id !== device.id && conn.device.gatt?.connected
    );
    if (otherActivePhysical.length === 0) {
      throw initialErr;
    }
    for (const other of otherActivePhysical) {
      try {
        other.device.gatt?.disconnect();
      } catch {
        // Abaikan error pemutusan GATT sebelumnya
      }
    }
    await delay(240);
    server = await connectGattWithRetry(device, 2);
  }
  const characteristic = await resolveWritableCharacteristic(server);
  const deviceName = device.name?.trim() || "Printer Thermal Bluetooth";

  knownDevicesById.set(device.id, device);
  stationDevices.set(stationId, device);
  manualDisconnectedStations.delete(stationId);
  registerDeviceDisconnectListener(device);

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

function collectClaimedDeviceIdsExcluding(
  excludeStationId: string
): Set<string> {
  const claimed = new Set<string>();
  for (const [slotId, conn] of stationConnections.entries()) {
    if (slotId !== excludeStationId) {
      claimed.add(conn.device.id);
    }
  }
  for (const [slotId, dev] of stationDevices.entries()) {
    if (slotId !== excludeStationId) {
      claimed.add(dev.id);
    }
  }
  for (const [slotId, meta] of Object.entries(loadStationRegistryMap())) {
    if (slotId !== excludeStationId) {
      claimed.add(meta.deviceId);
    }
  }
  return claimed;
}

function findMatchingPermittedDevice(
  permittedDevices: ReadonlyArray<BluetoothDeviceLike>,
  target: {
    stationId: string;
    btDeviceId?: string | null;
    btDeviceName?: string | null;
    localMeta?: { deviceId: string; deviceName: string } | null;
  }
): BluetoothDeviceLike | undefined {
  const poolMap = new Map<string, BluetoothDeviceLike>();
  for (const dev of knownDevicesById.values()) {
    poolMap.set(dev.id, dev);
  }
  for (const dev of permittedDevices) {
    poolMap.set(dev.id, dev);
  }

  return selectMatchingPermittedBluetoothDevice(Array.from(poolMap.values()), {
    btDeviceId: target.btDeviceId,
    btDeviceName: target.btDeviceName,
    localMeta: target.localMeta,
    claimedDeviceIds: collectClaimedDeviceIdsExcluding(target.stationId),
  });
}

async function resolveCachedOrPermittedDeviceForTarget(
  target: StationReconnectTarget
): Promise<BluetoothDeviceLike | null> {
  const cachedStationDevice = stationDevices.get(target.stationId);
  if (cachedStationDevice) {
    return cachedStationDevice;
  }

  const localMeta = loadSavedStationPrinterMeta(target.stationId);
  const directById =
    (localMeta?.deviceId ? knownDevicesById.get(localMeta.deviceId) : undefined) ??
    (target.btDeviceId ? knownDevicesById.get(target.btDeviceId) : undefined);
  if (directById) {
    return directById;
  }

  const bt = getNavigatorBluetooth();
  if (!bt || typeof bt.getDevices !== "function") {
    return null;
  }

  try {
    const permittedDevices = await bt.getDevices();
    for (const dev of permittedDevices) {
      knownDevicesById.set(dev.id, dev);
    }
    return (
      findMatchingPermittedDevice(permittedDevices, {
        stationId: target.stationId,
        btDeviceId: target.btDeviceId,
        btDeviceName: target.btDeviceName,
        localMeta,
      }) ?? null
    );
  } catch {
    return null;
  }
}

/**
 * Mengaktifkan deteksi beacon BLE singkat (`watchAdvertisements`) pada perangkat hasil
 * `navigator.bluetooth.getDevices()` pasca-refresh agar Chrome mengenali kembali printer
 * sebelum membuka koneksi GATT.
 */
async function wakeDeviceViaAdvertisementIfSupported(
  device: BluetoothDeviceLike,
  timeoutMs = 1500
): Promise<void> {
  if (typeof device.watchAdvertisements !== "function") {
    return;
  }
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  await new Promise<void>((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      device.removeEventListener?.("advertisementreceived", onAd);
      try {
        controller?.abort();
      } catch {
        // Abaikan error saat menghentikan pemindaian advertisement
      }
      resolve();
    };
    const onAd = () => done();
    const timer = setTimeout(done, timeoutMs);
    device.addEventListener?.("advertisementreceived", onAd);
    Promise.resolve(
      device.watchAdvertisements?.(
        controller ? { signal: controller.signal } : undefined
      )
    ).catch(() => {
      done();
    });
  });
}

/**
 * Mencoba menyambungkan ulang beberapa station printer sekaligus mengembalikan laporan statusnya.
 */
export async function reconnectStationPrintersWithReport(
  targets: ReadonlyArray<StationReconnectTarget>
): Promise<ReconnectStationsReport> {
  return enqueueBluetoothOperation(async () => {
    const bt = getNavigatorBluetooth();
    const browserSupportsGetDevices = Boolean(
      bt && typeof bt.getDevices === "function"
    );
    let permittedDevices: BluetoothDeviceLike[] = [];
    if (bt && typeof bt.getDevices === "function") {
      try {
        permittedDevices = await bt.getDevices();
        for (const dev of permittedDevices) {
          knownDevicesById.set(dev.id, dev);
        }
      } catch {
        permittedDevices = [];
      }
    }

    let connectedCount = 0;
    let savedTargetCount = 0;

    for (const target of targets) {
      if (manualDisconnectedStations.has(target.stationId)) {
        continue;
      }

      const localMeta = loadSavedStationPrinterMeta(target.stationId);
      const hasSavedBinding = Boolean(
        stationDevices.get(target.stationId) ||
          target.btDeviceId ||
          target.btDeviceName ||
          localMeta
      );
      if (hasSavedBinding) {
        savedTargetCount += 1;
      }

      const existing = stationConnections.get(target.stationId);
      if (existing?.device.gatt?.connected) {
        connectedCount += 1;
        notifyStationState(target.stationId, {
          status: "connected",
          deviceId: existing.device.id,
          deviceName: existing.deviceName,
        });
        continue;
      }

      const matched =
        stationDevices.get(target.stationId) ??
        findMatchingPermittedDevice(permittedDevices, {
          stationId: target.stationId,
          btDeviceId: target.btDeviceId,
          btDeviceName: target.btDeviceName,
          localMeta,
        });

      if (!matched) continue;

      const label =
        matched.name?.trim() ||
        target.btDeviceName ||
        localMeta?.deviceName ||
        "Printer";
      notifyStationState(target.stationId, {
        status: "connecting",
        deviceId: matched.id,
        deviceName: label,
      });

      try {
        await attachStationDeviceConnection(target.stationId, matched);
        connectedCount += 1;
      } catch {
        if (typeof matched.watchAdvertisements === "function") {
          try {
            await wakeDeviceViaAdvertisementIfSupported(matched, 1500);
            await delay(80);
            await attachStationDeviceConnection(target.stationId, matched);
            connectedCount += 1;
            continue;
          } catch {
            // Lanjut ke status disconnected bila tetap gagal
          }
        }
        notifyStationState(target.stationId, {
          status: "disconnected",
          deviceId: matched.id,
          deviceName: label,
        });
      }
    }

    return {
      states: snapshotStationStates(),
      connectedCount,
      savedTargetCount,
      permittedDeviceCount: permittedDevices.length,
      browserSupportsGetDevices,
    };
  });
}

/**
 * Mencoba menyambungkan ulang beberapa station printer yang sudah pernah dipasangkan di browser ini
 * secara serial melalui antrean GATT agar tidak saling memutus koneksi.
 */
export async function tryReconnectStationPrinters(
  targets: ReadonlyArray<StationReconnectTarget>
): Promise<Record<string, BluetoothPrinterState>> {
  const report = await reconnectStationPrintersWithReport(targets);
  return report.states;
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
    await enqueueBluetoothOperation(async () => {
      await attachStationDeviceConnection(stationId, device);
    });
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
  manualDisconnectedStations.add(stationId);
  const targetConn = stationConnections.get(stationId);
  stationConnections.delete(stationId);
  stationDevices.delete(stationId);
  notifyStationState(stationId, DISCONNECTED_STATE);

  if (!targetConn) {
    return;
  }

  const deviceId = targetConn.device.id;
  // Putus GATT fisik hanya jika tidak ada station lain yang memakai device fisik yang sama
  const stillUsedElsewhere = Array.from(stationConnections.values()).some(
    (conn) => conn.device.id === deviceId
  );
  if (!stillUsedElsewhere && targetConn.device.gatt?.connected) {
    try {
      targetConn.device.gatt.disconnect();
    } catch {
      // Abaikan error saat memutus GATT
    }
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
  const dev = stationDevices.get(fromSlotId);
  const meta = loadSavedStationPrinterMeta(fromSlotId);

  if (dev) {
    stationDevices.set(toStationId, dev);
    stationDevices.delete(fromSlotId);
  }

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

async function sendChunkedPayload(
  characteristic: BluetoothRemoteGATTCharacteristicLike,
  bytes: Uint8Array,
  chunkSize: number,
  chunkDelayMs: number
): Promise<void> {
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    await writeChunk(characteristic, chunk);
    if (offset + chunkSize < bytes.length) {
      await delay(chunkDelayMs);
    }
  }
}

async function ensureStationReadyForPrint(
  stationId: string,
  options?: {
    promptIfDisconnected?: boolean;
    btDeviceId?: string | null;
    btDeviceName?: string | null;
  }
): Promise<ActivePrinterConnection> {
  manualDisconnectedStations.delete(stationId);

  let connection = stationConnections.get(stationId);
  if (connection?.device.gatt?.connected) {
    return connection;
  }

  // 1. Coba sambung ulang silent memakai handle device tersimpan di memori / Web Bluetooth getDevices
  const targetDevice =
    connection?.device ??
    (await resolveCachedOrPermittedDeviceForTarget({
      stationId,
      btDeviceId: options?.btDeviceId,
      btDeviceName: options?.btDeviceName,
    }));

  if (targetDevice) {
    try {
      connection = await attachStationDeviceConnection(stationId, targetDevice);
      return connection;
    } catch {
      connection = undefined;
    }
  }

  // 2. Bila tetap belum terhubung dan diizinkan prompt manual, minta pilih perangkat
  if (!connection && options?.promptIfDisconnected !== false) {
    const bt = ensureBluetoothAvailable();
    const prevState = getStationPrinterState(stationId);
    notifyStationState(stationId, {
      status: "connecting",
      deviceId: prevState.deviceId,
      deviceName: prevState.deviceName,
    });
    const picked = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: KNOWN_THERMAL_SERVICE_UUIDS,
    });
    connection = await attachStationDeviceConnection(stationId, picked);
    return connection;
  }

  throw new Error(
    "Printer Bluetooth terputus atau belum dipasangkan di perangkat ini. Klik Hubungkan BT untuk menyambung ulang."
  );
}

async function executeStationPrintInternal(
  stationId: string,
  bytes: Uint8Array,
  options?: {
    promptIfDisconnected?: boolean;
    btDeviceId?: string | null;
    btDeviceName?: string | null;
  }
): Promise<{ deviceName: string }> {
  let connection = await ensureStationReadyForPrint(stationId, options);

  // Bila berpindah ke printer fisik berbeda (mis. Depan <-> Belakang), beri jeda stabilisasi singkat
  if (
    lastActivePhysicalDeviceId &&
    lastActivePhysicalDeviceId !== connection.device.id
  ) {
    await delay(140);
  }

  notifyStationState(stationId, {
    status: "printing",
    deviceId: connection.device.id,
    deviceName: connection.deviceName,
  });

  try {
    try {
      // Chunk konservatif 48 byte + jeda 24ms agar buffer RX printer BLE tidak overflow
      await sendChunkedPayload(connection.characteristic, bytes, 48, 24);
    } catch {
      // Bila terputus di tengah atau MTU lebih kecil (20 byte), sambung ulang GATT & ulangi secara aman
      if (connection.device.gatt && !connection.device.gatt.connected) {
        await delay(260);
      }
      connection = await attachStationDeviceConnection(
        stationId,
        connection.device
      );
      await delay(120);
      await sendChunkedPayload(connection.characteristic, bytes, 20, 36);
    }

    lastActivePhysicalDeviceId = connection.device.id;
    // Biarkan buffer printer selesai menarik data sebelum melepas antrean ke station lain
    await delay(150);

    return { deviceName: connection.deviceName };
  } finally {
    const active = stationConnections.get(stationId);
    if (active && active.device.gatt?.connected) {
      notifyStationState(stationId, {
        status: "connected",
        deviceId: active.device.id,
        deviceName: active.deviceName,
      });
    } else {
      notifyStationState(stationId, {
        status: "disconnected",
        deviceId: connection.device.id,
        deviceName: connection.deviceName,
      });
    }
  }
}

/**
 * Mengirim payload ESC/POS ke station printer tertentu melalui antrean GATT serial & auto-reconnect.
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
  return enqueueBluetoothOperation(() =>
    executeStationPrintInternal(stationId, bytes, options)
  );
}

/**
 * Mengirim payload ESC/POS ke beberapa station printer (mis. Kasir + Bar/Checker + Dapur) secara berurutan
 * melalui antrean serial agar printer depan dan belakang tidak pernah bertabrakan.
 */
export async function printOrderToStations(
  jobs: ReadonlyArray<StationPrintJob>
): Promise<MultiStationPrintResult> {
  if (jobs.length === 0) {
    return { outcomes: [], successCount: 0, failureCount: 0 };
  }

  return enqueueBluetoothOperation(async () => {
    const outcomes: StationPrintOutcome[] = [];
    for (let i = 0; i < jobs.length; i += 1) {
      const job = jobs[i];
      if (!job) continue;

      try {
        const res = await executeStationPrintInternal(job.stationId, job.bytes, {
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

      if (i + 1 < jobs.length) {
        await delay(240);
      }
    }

    return {
      outcomes,
      successCount: outcomes.filter((o) => o.ok).length,
      failureCount: outcomes.filter((o) => !o.ok).length,
    };
  });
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
