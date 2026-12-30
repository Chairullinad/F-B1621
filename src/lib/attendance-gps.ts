import { z } from "zod";

export const MAX_ALLOWED_GPS_NETWORK_DRIFT_METERS = 5000;
export const MAX_PLAUSIBLE_TRAVEL_SPEED_KMH = 200;
export const MIN_TELEPORT_CHECK_DISTANCE_METERS = 5000;
export const MAX_TRAVEL_CHECK_WINDOW_MS = 2 * 60 * 60 * 1000;
export const MAX_ACCEPTED_GPS_ACCURACY_METERS = 5000;

export const ATTENDANCE_RADIUS_PRESETS = [25, 50, 100, 200, 500] as const;

export const attendanceGpsClockSchema = z.object({
  latitude: z
    .number()
    .finite()
    .min(-90, "Latitude tidak valid.")
    .max(90, "Latitude tidak valid."),
  longitude: z
    .number()
    .finite()
    .min(-180, "Longitude tidak valid.")
    .max(180, "Longitude tidak valid."),
  isMockLocation: z.boolean().optional(),
  locationAccuracy: z.number().finite().min(0).max(100000).nullable().optional(),
  locationProvider: z.string().trim().max(80).nullable().optional(),
  gpsNetworkDriftMeters: z.number().finite().min(0).max(25000000).nullable().optional(),
  altitudeMeters: z.number().finite().min(-500).max(15000).nullable().optional(),
  notes: z.string().trim().max(250).nullable().optional(),
  sourceChannel: z.enum(["mobile", "web"]).default("web"),
});

export type AttendanceGpsClockPayload = z.infer<typeof attendanceGpsClockSchema>;

export const saveAttendanceLocationSchema = z.object({
  id: z.string().uuid().optional(),
  outletId: z.string().uuid("ID cabang tidak valid.").nullable().optional(),
  code: z.string().trim().max(32).optional(),
  name: z
    .string()
    .trim()
    .min(2, "Nama lokasi minimal 2 karakter.")
    .max(120, "Nama lokasi maksimal 120 karakter."),
  address: z.string().trim().max(300).nullable().optional(),
  latitude: z
    .number()
    .finite()
    .min(-90, "Latitude harus antara -90 sampai 90.")
    .max(90, "Latitude harus antara -90 sampai 90."),
  longitude: z
    .number()
    .finite()
    .min(-180, "Longitude harus antara -180 sampai 180.")
    .max(180, "Longitude harus antara -180 sampai 180."),
  radiusMeters: z
    .number()
    .int("Radius harus bilangan bulat meter.")
    .min(10, "Radius minimal 10 meter.")
    .max(5000, "Radius maksimal 5.000 meter."),
  isActive: z.boolean().default(true),
});

export type SaveAttendanceLocationPayload = z.infer<typeof saveAttendanceLocationSchema>;

export interface AttendanceLocationCandidate {
  id: string;
  outletId: string | null;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
}

export interface GeofenceEvaluationResult {
  isValid: boolean;
  matchedLocation: AttendanceLocationCandidate | null;
  distanceMeters: number | null;
  nearestLocationName: string | null;
  nearestRadiusMeters: number | null;
  errorMsg: string | null;
}

/**
 * Menghitung jarak antara dua koordinat bumi dalam meter (rumus Haversine).
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Validasi integritas sinyal GPS perangkat untuk memblokir Fake GPS / Mock Location.
 */
export function validateLocationIntegrityReason(telemetry: {
  latitude?: number;
  longitude?: number;
  isMockLocation?: boolean;
  locationAccuracy?: number | null;
  gpsNetworkDriftMeters?: number | null;
}): string | null {
  if (telemetry.isMockLocation === true) {
    return "Lokasi palsu (Fake GPS / Mock Location) terdeteksi pada perangkat. Matikan aplikasi lokasi palsu dan opsi Mock Location di Developer Options sebelum absen.";
  }

  if (
    typeof telemetry.latitude !== "number" ||
    typeof telemetry.longitude !== "number" ||
    !Number.isFinite(telemetry.latitude) ||
    !Number.isFinite(telemetry.longitude) ||
    (telemetry.latitude === 0 && telemetry.longitude === 0)
  ) {
    return "Koordinat GPS (0, 0) tidak valid. Pastikan layanan lokasi GPS perangkat aktif dan memiliki sinyal.";
  }

  if (
    typeof telemetry.gpsNetworkDriftMeters === "number" &&
    Number.isFinite(telemetry.gpsNetworkDriftMeters) &&
    telemetry.gpsNetworkDriftMeters > MAX_ALLOWED_GPS_NETWORK_DRIFT_METERS
  ) {
    const km = (telemetry.gpsNetworkDriftMeters / 1000).toFixed(1);
    return `Lokasi GPS berbeda ${km} km dari lokasi jaringan seluler/Wi-Fi. Matikan Fake GPS atau VPN lokasi lalu coba lagi.`;
  }

  if (
    typeof telemetry.locationAccuracy === "number" &&
    Number.isFinite(telemetry.locationAccuracy)
  ) {
    if (telemetry.locationAccuracy <= 0) {
      return "Telemetry akurasi GPS tidak wajar (0 m). Muat ulang sinyal GPS asli perangkat Anda.";
    }
    if (telemetry.locationAccuracy > MAX_ACCEPTED_GPS_ACCURACY_METERS) {
      return `Akurasi GPS terlalu rendah (±${Math.round(telemetry.locationAccuracy)} m). Berpindahlah ke area terbuka agar GPS lebih presisi.`;
    }
  }

  return null;
}

/**
 * Mendeteksi perpindahan lokasi mustahil (> 200 km/jam untuk jarak >= 5 km dalam 2 jam)
 * dibanding absensi terakhir karyawan sebagai lapis Anti-Fake GPS di server.
 */
export function evaluateImpossibleTravel(params: {
  prevLat?: number | null;
  prevLng?: number | null;
  prevTime?: Date | string | null;
  nextLat: number;
  nextLng: number;
  nextTime: Date;
}): {
  suspicious: boolean;
  distanceMeters: number;
  speedKmh: number;
  elapsedMinutes: number;
} {
  const { prevLat, prevLng, prevTime, nextLat, nextLng, nextTime } = params;
  if (
    typeof prevLat !== "number" ||
    typeof prevLng !== "number" ||
    !Number.isFinite(prevLat) ||
    !Number.isFinite(prevLng) ||
    !prevTime ||
    (prevLat === 0 && prevLng === 0) ||
    (nextLat === 0 && nextLng === 0)
  ) {
    return { suspicious: false, distanceMeters: 0, speedKmh: 0, elapsedMinutes: 0 };
  }

  const prevDate = new Date(prevTime);
  if (Number.isNaN(prevDate.getTime())) {
    return { suspicious: false, distanceMeters: 0, speedKmh: 0, elapsedMinutes: 0 };
  }

  const elapsedMs = nextTime.getTime() - prevDate.getTime();
  if (elapsedMs <= 0 || elapsedMs > MAX_TRAVEL_CHECK_WINDOW_MS) {
    return { suspicious: false, distanceMeters: 0, speedKmh: 0, elapsedMinutes: 0 };
  }

  const distanceMeters = Math.round(
    calculateDistanceMeters(prevLat, prevLng, nextLat, nextLng)
  );
  if (distanceMeters < MIN_TELEPORT_CHECK_DISTANCE_METERS) {
    return {
      suspicious: false,
      distanceMeters,
      speedKmh: 0,
      elapsedMinutes: Math.max(1, Math.round(elapsedMs / 60000)),
    };
  }

  const elapsedHours = Math.max(elapsedMs / 3_600_000, 1 / 3600);
  const speedKmh = Math.round(distanceMeters / 1000 / elapsedHours);
  return {
    suspicious: speedKmh > MAX_PLAUSIBLE_TRAVEL_SPEED_KMH,
    distanceMeters,
    speedKmh,
    elapsedMinutes: Math.max(1, Math.round(elapsedMs / 60000)),
  };
}

/**
 * Mencocokkan koordinat karyawan terhadap lokasi absensi aktif yang ditetapkan Owner.
 * Memprioritaskan lokasi cabang staf dan lokasi global (`outletId === null`),
 * lalu memilih titik terdekat jika ada beberapa lokasi yang saling tumpang tindih.
 */
export function matchActiveAttendanceLocation(params: {
  latitude: number;
  longitude: number;
  locations: ReadonlyArray<AttendanceLocationCandidate>;
  staffOutletId?: string | null;
}): GeofenceEvaluationResult {
  const { latitude, longitude, locations, staffOutletId } = params;
  const eligible = locations.filter(
    (loc) =>
      loc.isActive &&
      (loc.outletId === null || !staffOutletId || loc.outletId === staffOutletId)
  );

  if (eligible.length === 0) {
    return {
      isValid: false,
      matchedLocation: null,
      distanceMeters: null,
      nearestLocationName: null,
      nearestRadiusMeters: null,
      errorMsg:
        "Owner belum menambahkan titik lokasi absensi aktif untuk cabang ini. Hubungi Owner terlebih dahulu.",
    };
  }

  let nearestLoc: AttendanceLocationCandidate | null = null;
  let nearestDistance = Infinity;
  let bestMatch: AttendanceLocationCandidate | null = null;
  let bestMatchDistance = Infinity;

  for (const loc of eligible) {
    const distance = Math.round(
      calculateDistanceMeters(latitude, longitude, loc.latitude, loc.longitude)
    );
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestLoc = loc;
    }
    if (distance <= loc.radiusMeters && distance < bestMatchDistance) {
      bestMatchDistance = distance;
      bestMatch = loc;
    }
  }

  if (bestMatch) {
    return {
      isValid: true,
      matchedLocation: bestMatch,
      distanceMeters: bestMatchDistance,
      nearestLocationName: bestMatch.name,
      nearestRadiusMeters: bestMatch.radiusMeters,
      errorMsg: null,
    };
  }

  const distVal = Number.isFinite(nearestDistance) ? nearestDistance : null;
  const locName = nearestLoc?.name ?? "Lokasi Kantor";
  const radiusVal = nearestLoc?.radiusMeters ?? 100;

  return {
    isValid: false,
    matchedLocation: null,
    distanceMeters: distVal,
    nearestLocationName: locName,
    nearestRadiusMeters: radiusVal,
    errorMsg: `Anda berada ${distVal ?? "-"} m dari ${locName}. Absensi hanya dapat dilakukan di dalam radius ${radiusVal} m.`,
  };
}

/**
 * Mengekstrak koordinat Latitude & Longitude dari link Google Maps atau teks `"lat, lng"`.
 */
export function parseGoogleMapsCoordinates(
  rawInput: string
): { latitude: number; longitude: number } | null {
  const input = rawInput.trim();
  if (!input) return null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/,
  ];

  for (const regex of patterns) {
    const match = input.match(regex);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        return {
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        };
      }
    }
  }
  return null;
}

export function formatWorkDurationLabel(
  clockInIso: string,
  clockOutIso: string | null
): string {
  if (!clockOutIso) return "Sedang Bekerja";
  const inMs = new Date(clockInIso).getTime();
  const outMs = new Date(clockOutIso).getTime();
  if (Number.isNaN(inMs) || Number.isNaN(outMs) || outMs < inMs) return "-";
  const totalMinutes = Math.floor((outMs - inMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours <= 0) return `${mins} mnt`;
  return `${hours}j ${mins}m`;
}
