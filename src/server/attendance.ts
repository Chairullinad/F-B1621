"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { hasUserPermission } from "@/lib/auth";
import {
  attendanceGpsClockSchema,
  evaluateImpossibleTravel,
  formatWorkDurationLabel,
  matchActiveAttendanceLocation,
  saveAttendanceLocationSchema,
  validateLocationIntegrityReason,
  type AttendanceLocationCandidate,
} from "@/lib/attendance-gps";
import { toWibDateString } from "@/lib/datetime";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  AttendanceLocationRow,
  AttendanceRecordRow,
} from "@/lib/types/database";
import { requireStaffRole, type AuthenticatedStaff } from "@/server/auth";

export interface AttendanceLocationView {
  id: string;
  outletId: string | null;
  outletName: string | null;
  code: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
  createdAt: string;
}

export interface AttendanceRecordView {
  id: string;
  outletId: string | null;
  outletName: string | null;
  userId: string;
  employeeName: string;
  employeeRole: string;
  attendanceDate: string;
  clockInAt: string;
  clockInLocationName: string;
  clockInLat: number;
  clockInLng: number;
  clockInDistanceMeters: number;
  clockInAccuracyMeters: number | null;
  clockInProvider: string | null;
  clockInNotes: string | null;
  clockOutAt: string | null;
  clockOutLocationName: string | null;
  clockOutLat: number | null;
  clockOutLng: number | null;
  clockOutDistanceMeters: number | null;
  clockOutAccuracyMeters: number | null;
  clockOutProvider: string | null;
  clockOutNotes: string | null;
  sourceChannel: "mobile" | "web";
  durationLabel: string;
}

export interface FakeGpsSecurityLogView {
  id: number;
  createdAt: string;
  userId: string | null;
  role: string;
  device: string;
  ip: string;
  reason: string;
  employeeName: string | null;
  latitude: number | null;
  longitude: number | null;
  driftMeters: number | null;
  accuracyMeters: number | null;
  provider: string | null;
}

export interface AttendanceWorkspaceData {
  schemaMissing: boolean;
  schemaMessage: string | null;
  todayWibDate: string;
  currentUser: {
    userId: string;
    fullName: string;
    role: string;
    activeOutletId: string | null;
  };
  canClockAttendance: boolean;
  canManageLocations: boolean;
  outlets: Array<{ id: string; name: string }>;
  activeLocations: AttendanceLocationView[];
  allLocations: AttendanceLocationView[];
  activeOpenSession: AttendanceRecordView | null;
  todayCompletedSession: AttendanceRecordView | null;
  myRecords: AttendanceRecordView[];
  teamRecords: AttendanceRecordView[];
  securityLogs: FakeGpsSecurityLogView[];
  startDateYmd: string;
  endDateYmd: string;
}

export interface AttendanceMutationResult {
  ok: boolean;
  message: string;
  statusCode?: number;
  isSecurityBlocked?: boolean;
  record?: AttendanceRecordView;
  location?: AttendanceLocationView;
}

async function getServerRequestMeta(): Promise<{ ip: string; device: string }> {
  try {
    const hdrs = await headers();
    const forwardedFor = hdrs.get("x-forwarded-for");
    const ip =
      (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
      hdrs.get("x-real-ip") ??
      "127.0.0.1";
    const device = hdrs.get("user-agent") ?? "fnb1621-web";
    return { ip, device };
  } catch {
    return { ip: "127.0.0.1", device: "fnb1621-web" };
  }
}

function isMissingAttendanceSchemaError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const msg = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return (
    msg.includes("attendance_locations") ||
    msg.includes("attendance_records")
  ) && (msg.includes("does not exist") || msg.includes("42p01") || msg.includes("schema cache"));
}

function mapLocationRow(
  row: AttendanceLocationRow,
  outletMap: Map<string, string>
): AttendanceLocationView {
  const outletId = row.outlet_id ? String(row.outlet_id) : null;
  return {
    id: String(row.id),
    outletId,
    outletName: outletId ? outletMap.get(outletId) ?? null : "Semua Cabang",
    code: String(row.code),
    name: String(row.name),
    address: row.address ?? null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radiusMeters: Number(row.radius_meters),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

function mapRecordRow(
  row: AttendanceRecordRow,
  outletMap: Map<string, string>
): AttendanceRecordView {
  const outletId = row.outlet_id ? String(row.outlet_id) : null;
  return {
    id: String(row.id),
    outletId,
    outletName: outletId ? outletMap.get(outletId) ?? null : null,
    userId: String(row.user_id),
    employeeName: String(row.employee_name),
    employeeRole: String(row.employee_role),
    attendanceDate: String(row.attendance_date),
    clockInAt: String(row.clock_in_at),
    clockInLocationName: String(row.clock_in_location_name),
    clockInLat: Number(row.clock_in_lat),
    clockInLng: Number(row.clock_in_lng),
    clockInDistanceMeters: Number(row.clock_in_distance_meters),
    clockInAccuracyMeters:
      row.clock_in_accuracy_meters === null ? null : Number(row.clock_in_accuracy_meters),
    clockInProvider: row.clock_in_provider ?? null,
    clockInNotes: row.clock_in_notes ?? null,
    clockOutAt: row.clock_out_at ? String(row.clock_out_at) : null,
    clockOutLocationName: row.clock_out_location_name ?? null,
    clockOutLat: row.clock_out_lat === null ? null : Number(row.clock_out_lat),
    clockOutLng: row.clock_out_lng === null ? null : Number(row.clock_out_lng),
    clockOutDistanceMeters:
      row.clock_out_distance_meters === null ? null : Number(row.clock_out_distance_meters),
    clockOutAccuracyMeters:
      row.clock_out_accuracy_meters === null ? null : Number(row.clock_out_accuracy_meters),
    clockOutProvider: row.clock_out_provider ?? null,
    clockOutNotes: row.clock_out_notes ?? null,
    sourceChannel: row.source_channel === "web" ? "web" : "mobile",
    durationLabel: formatWorkDurationLabel(
      String(row.clock_in_at),
      row.clock_out_at ? String(row.clock_out_at) : null
    ),
  };
}

async function recordFakeGpsSecurityAudit(params: {
  staff: AuthenticatedStaff;
  actionLabel: "CLOCK_IN" | "CLOCK_OUT";
  reason: string;
  telemetry: {
    latitude: number;
    longitude: number;
    isMockLocation?: boolean;
    locationAccuracy?: number | null;
    locationProvider?: string | null;
    gpsNetworkDriftMeters?: number | null;
    altitudeMeters?: number | null;
    sourceChannel?: "mobile" | "web";
  };
  ip: string;
  device: string;
  extra?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      outlet_id: params.staff.selectedOutletId ?? params.staff.outletId ?? null,
      user_id: params.staff.userId,
      role: params.staff.role,
      device: params.device,
      ip: params.ip,
      action: "attendance.fake_gps_blocked",
      entity: "attendance",
      entity_id: params.staff.userId,
      before: null,
      after: {
        action_label: params.actionLabel,
        employee_name: params.staff.fullName,
        latitude: params.telemetry.latitude,
        longitude: params.telemetry.longitude,
        is_mock_location: params.telemetry.isMockLocation ?? false,
        location_accuracy: params.telemetry.locationAccuracy ?? null,
        location_provider: params.telemetry.locationProvider ?? null,
        gps_network_drift_meters: params.telemetry.gpsNetworkDriftMeters ?? null,
        altitude_meters: params.telemetry.altitudeMeters ?? null,
        source_channel: params.telemetry.sourceChannel ?? "web",
        ...(params.extra ?? {}),
      },
      reason: params.reason,
      prev_hash: "",
      hash: "",
    });
  } catch (err) {
    console.warn("[Attendance] Gagal mencatat audit log Fake GPS:", err);
  }
}

async function loadOutletLookup(
  staff: AuthenticatedStaff
): Promise<{ outlets: Array<{ id: string; name: string }>; outletMap: Map<string, string> }> {
  const admin = createSupabaseAdminClient();
  const baseQuery = admin
    .from("outlets")
    .select("id, name")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  const canManage =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "absensi_lokasi");

  const res = canManage ? await baseQuery : await baseQuery.eq("id", staff.outletId);
  const outlets = (res.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const outletMap = new Map<string, string>(outlets.map((o) => [o.id, o.name]));
  return { outlets, outletMap };
}

export async function getAttendanceWorkspaceDataForStaff(
  staff: AuthenticatedStaff,
  options?: {
    startDateYmd?: string;
    endDateYmd?: string;
    filterOutletId?: string | null;
  }
): Promise<AttendanceWorkspaceData> {
  const admin = createSupabaseAdminClient();
  const todayWibDate = toWibDateString(new Date());
  const startDateYmd = options?.startDateYmd?.trim() || todayWibDate;
  const endDateYmd = options?.endDateYmd?.trim() || todayWibDate;

  const canClockAttendance = hasUserPermission(
    staff.role,
    staff.customPermissions,
    "absensi"
  );
  const canManageLocations =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "absensi_lokasi");

  const effectiveOutletId = staff.selectedOutletId ?? staff.outletId ?? null;
  const { outlets, outletMap } = await loadOutletLookup(staff);

  const locRes = await admin
    .from("attendance_locations")
    .select("*")
    .is("deleted_at", null)
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: true });

  if (isMissingAttendanceSchemaError(locRes.error)) {
    return {
      schemaMissing: true,
      schemaMessage:
        "Tabel absensi GPS belum tersedia di database. Jalankan migrasi Supabase 20261230000029_attendance_gps_locations.sql terlebih dahulu.",
      todayWibDate,
      currentUser: {
        userId: staff.userId,
        fullName: staff.fullName,
        role: staff.role,
        activeOutletId: effectiveOutletId,
      },
      canClockAttendance,
      canManageLocations,
      outlets,
      activeLocations: [],
      allLocations: [],
      activeOpenSession: null,
      todayCompletedSession: null,
      myRecords: [],
      teamRecords: [],
      securityLogs: [],
      startDateYmd,
      endDateYmd,
    };
  }

  const allLocationRows = (locRes.data ?? []) as AttendanceLocationRow[];
  const allLocations = allLocationRows.map((row) => mapLocationRow(row, outletMap));
  const activeLocations = allLocations.filter(
    (loc) =>
      loc.isActive &&
      (loc.outletId === null || !effectiveOutletId || loc.outletId === effectiveOutletId)
  );

  const myRes = await admin
    .from("attendance_records")
    .select("*")
    .eq("user_id", staff.userId)
    .is("deleted_at", null)
    .order("clock_in_at", { ascending: false })
    .limit(40);

  if (isMissingAttendanceSchemaError(myRes.error)) {
    return {
      schemaMissing: true,
      schemaMessage:
        "Tabel attendance_records belum tersedia di database. Jalankan migrasi Supabase 20261230000029_attendance_gps_locations.sql terlebih dahulu.",
      todayWibDate,
      currentUser: {
        userId: staff.userId,
        fullName: staff.fullName,
        role: staff.role,
        activeOutletId: effectiveOutletId,
      },
      canClockAttendance,
      canManageLocations,
      outlets,
      activeLocations,
      allLocations: canManageLocations ? allLocations : [],
      activeOpenSession: null,
      todayCompletedSession: null,
      myRecords: [],
      teamRecords: [],
      securityLogs: [],
      startDateYmd,
      endDateYmd,
    };
  }

  const myRecords = ((myRes.data ?? []) as AttendanceRecordRow[]).map((row) =>
    mapRecordRow(row, outletMap)
  );

  // Sesi aktif (belum clock-out, maksimal 24 jam terakhir atau tanggal hari ini)
  const activeOpenSession =
    myRecords.find((r) => {
      if (r.clockOutAt !== null) return false;
      const ageMs = Date.now() - new Date(r.clockInAt).getTime();
      return r.attendanceDate === todayWibDate || ageMs <= 24 * 60 * 60 * 1000;
    }) ?? null;

  const todayCompletedSession =
    myRecords.find((r) => r.attendanceDate === todayWibDate && r.clockOutAt !== null) ?? null;

  let teamRecords: AttendanceRecordView[] = [];
  let securityLogs: FakeGpsSecurityLogView[] = [];

  if (canManageLocations) {
    let teamQuery = admin
      .from("attendance_records")
      .select("*")
      .is("deleted_at", null)
      .gte("attendance_date", startDateYmd)
      .lte("attendance_date", endDateYmd)
      .order("clock_in_at", { ascending: false })
      .limit(200);

    const filterOutlet = options?.filterOutletId?.trim();
    if (filterOutlet) {
      teamQuery = teamQuery.eq("outlet_id", filterOutlet);
    }

    const teamRes = await teamQuery;
    teamRecords = ((teamRes.data ?? []) as AttendanceRecordRow[]).map((row) =>
      mapRecordRow(row, outletMap)
    );

    const secRes = await admin
      .from("audit_logs")
      .select("id, created_at, user_id, role, device, ip, reason, after")
      .eq("action", "attendance.fake_gps_blocked")
      .order("created_at", { ascending: false })
      .limit(40);

    securityLogs = (secRes.data ?? []).map((row) => {
      const after = (row.after ?? {}) as Record<string, unknown>;
      return {
        id: Number(row.id),
        createdAt: String(row.created_at),
        userId: row.user_id ? String(row.user_id) : null,
        role: String(row.role ?? ""),
        device: String(row.device ?? ""),
        ip: String(row.ip ?? ""),
        reason: String(row.reason ?? "Anomali GPS terdeteksi"),
        employeeName:
          typeof after.employee_name === "string" ? after.employee_name : null,
        latitude: typeof after.latitude === "number" ? after.latitude : null,
        longitude: typeof after.longitude === "number" ? after.longitude : null,
        driftMeters:
          typeof after.gps_network_drift_meters === "number"
            ? Math.round(after.gps_network_drift_meters)
            : null,
        accuracyMeters:
          typeof after.location_accuracy === "number"
            ? Math.round(after.location_accuracy)
            : null,
        provider:
          typeof after.location_provider === "string" ? after.location_provider : null,
      };
    });
  }

  return {
    schemaMissing: false,
    schemaMessage: null,
    todayWibDate,
    currentUser: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      activeOutletId: effectiveOutletId,
    },
    canClockAttendance,
    canManageLocations,
    outlets,
    activeLocations,
    allLocations: canManageLocations ? allLocations : [],
    activeOpenSession,
    todayCompletedSession,
    myRecords,
    teamRecords,
    securityLogs,
    startDateYmd,
    endDateYmd,
  };
}

async function runAntiFakeGpsAndGeofenceChecks(params: {
  staff: AuthenticatedStaff;
  actionLabel: "CLOCK_IN" | "CLOCK_OUT";
  rawPayload: unknown;
  ip: string;
  device: string;
  now: Date;
}): Promise<
  | {
      ok: true;
      parsed: z.infer<typeof attendanceGpsClockSchema>;
      matchedLocation: AttendanceLocationCandidate;
      distanceMeters: number;
      outletMap: Map<string, string>;
    }
  | {
      ok: false;
      result: AttendanceMutationResult;
    }
> {
  if (!hasUserPermission(params.staff.role, params.staff.customPermissions, "absensi")) {
    return {
      ok: false,
      result: {
        ok: false,
        statusCode: 403,
        message: "Akun Anda tidak memiliki izin melakukan absensi.",
      },
    };
  }

  const parsed = attendanceGpsClockSchema.safeParse(params.rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      result: {
        ok: false,
        statusCode: 400,
        message: parsed.error.issues[0]?.message ?? "Data koordinat GPS tidak valid.",
      },
    };
  }

  const payload = parsed.data;
  const integrityErr = validateLocationIntegrityReason({
    latitude: payload.latitude,
    longitude: payload.longitude,
    isMockLocation: payload.isMockLocation,
    locationAccuracy: payload.locationAccuracy,
    gpsNetworkDriftMeters: payload.gpsNetworkDriftMeters,
  });

  if (integrityErr) {
    await recordFakeGpsSecurityAudit({
      staff: params.staff,
      actionLabel: params.actionLabel,
      reason: integrityErr,
      telemetry: payload,
      ip: params.ip,
      device: params.device,
    });
    return {
      ok: false,
      result: {
        ok: false,
        statusCode: 400,
        isSecurityBlocked: true,
        message: integrityErr,
      },
    };
  }

  const admin = createSupabaseAdminClient();

  // Cek Impossible Travel terhadap absensi 2 jam terakhir karyawan
  const twoHoursAgoIso = new Date(params.now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const recentRes = await admin
    .from("attendance_records")
    .select(
      "id, clock_in_at, clock_in_lat, clock_in_lng, clock_out_at, clock_out_lat, clock_out_lng"
    )
    .eq("user_id", params.staff.userId)
    .is("deleted_at", null)
    .gte("updated_at", twoHoursAgoIso)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (recentRes.error && isMissingAttendanceSchemaError(recentRes.error)) {
    return {
      ok: false,
      result: {
        ok: false,
        statusCode: 503,
        message: "Tabel absensi GPS belum dimigrasi di database.",
      },
    };
  }

  if (recentRes.data) {
    const rec = recentRes.data;
    const useOutPoint =
      Boolean(rec.clock_out_at) &&
      typeof rec.clock_out_lat === "number" &&
      typeof rec.clock_out_lng === "number";
    const prevLat = useOutPoint ? rec.clock_out_lat : rec.clock_in_lat;
    const prevLng = useOutPoint ? rec.clock_out_lng : rec.clock_in_lng;
    const prevTime = useOutPoint ? rec.clock_out_at : rec.clock_in_at;

    const travelEval = evaluateImpossibleTravel({
      prevLat,
      prevLng,
      prevTime,
      nextLat: payload.latitude,
      nextLng: payload.longitude,
      nextTime: params.now,
    });

    if (travelEval.suspicious) {
      const kmText = (travelEval.distanceMeters / 1000).toFixed(1);
      const reason = `Anomali perpindahan lokasi terdeteksi (${kmText} km dalam ${travelEval.elapsedMinutes} menit). Pastikan Anda tidak memakai Fake GPS.`;
      await recordFakeGpsSecurityAudit({
        staff: params.staff,
        actionLabel: params.actionLabel,
        reason,
        telemetry: payload,
        ip: params.ip,
        device: params.device,
        extra: {
          previous_record_id: String(rec.id),
          distance_meters: travelEval.distanceMeters,
          speed_kmh: travelEval.speedKmh,
          elapsed_minutes: travelEval.elapsedMinutes,
        },
      });
      return {
        ok: false,
        result: {
          ok: false,
          statusCode: 400,
          isSecurityBlocked: true,
          message: reason,
        },
      };
    }
  }

  const locRes = await admin
    .from("attendance_locations")
    .select("*")
    .eq("is_active", true)
    .is("deleted_at", null);

  if (isMissingAttendanceSchemaError(locRes.error)) {
    return {
      ok: false,
      result: {
        ok: false,
        statusCode: 503,
        message: "Tabel lokasi absensi belum dimigrasi di database.",
      },
    };
  }

  const candidates: AttendanceLocationCandidate[] = (
    (locRes.data ?? []) as AttendanceLocationRow[]
  ).map((row) => ({
    id: String(row.id),
    outletId: row.outlet_id ? String(row.outlet_id) : null,
    name: String(row.name),
    address: row.address ?? null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    radiusMeters: Number(row.radius_meters),
    isActive: Boolean(row.is_active),
  }));

  const effectiveOutletId = params.staff.selectedOutletId ?? params.staff.outletId ?? null;
  const geofence = matchActiveAttendanceLocation({
    latitude: payload.latitude,
    longitude: payload.longitude,
    locations: candidates,
    staffOutletId: effectiveOutletId,
  });

  if (!geofence.isValid || !geofence.matchedLocation || geofence.distanceMeters === null) {
    return {
      ok: false,
      result: {
        ok: false,
        statusCode: 400,
        message:
          geofence.errorMsg ?? "Koordinat GPS berada di luar radius lokasi absensi yang diizinkan.",
      },
    };
  }

  const { outletMap } = await loadOutletLookup(params.staff);
  return {
    ok: true,
    parsed: payload,
    matchedLocation: geofence.matchedLocation,
    distanceMeters: geofence.distanceMeters,
    outletMap,
  };
}

export async function performAttendanceClockInForStaff(
  staff: AuthenticatedStaff,
  rawPayload: unknown,
  meta?: { ip?: string; device?: string }
): Promise<AttendanceMutationResult> {
  const reqMeta = meta?.ip && meta?.device ? { ip: meta.ip, device: meta.device } : await getServerRequestMeta();
  const now = new Date();
  const checked = await runAntiFakeGpsAndGeofenceChecks({
    staff,
    actionLabel: "CLOCK_IN",
    rawPayload,
    ip: reqMeta.ip,
    device: reqMeta.device,
    now,
  });

  if (!checked.ok) {
    return checked.result;
  }

  const admin = createSupabaseAdminClient();
  const todayWib = toWibDateString(now);

  // Pastikan tidak ada sesi aktif terbuka (hari ini atau 24 jam terakhir)
  const openRes = await admin
    .from("attendance_records")
    .select("id")
    .eq("user_id", staff.userId)
    .is("clock_out_at", null)
    .is("deleted_at", null)
    .order("clock_in_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (openRes.data) {
    return {
      ok: false,
      statusCode: 409,
      message:
        "Anda masih memiliki sesi Absen Masuk aktif yang belum Absen Pulang. Silakan Absen Pulang terlebih dahulu.",
    };
  }

  const { parsed, matchedLocation, distanceMeters, outletMap } = checked;
  const resolvedOutletId =
    matchedLocation.outletId ?? staff.selectedOutletId ?? staff.outletId ?? null;

  const insertRes = await admin
    .from("attendance_records")
    .insert({
      outlet_id: resolvedOutletId,
      user_id: staff.userId,
      employee_name: staff.fullName,
      employee_role: staff.role,
      attendance_date: todayWib,
      clock_in_at: now.toISOString(),
      clock_in_location_id: matchedLocation.id,
      clock_in_location_name: matchedLocation.name,
      clock_in_lat: parsed.latitude,
      clock_in_lng: parsed.longitude,
      clock_in_distance_meters: distanceMeters,
      clock_in_accuracy_meters: parsed.locationAccuracy ?? null,
      clock_in_provider: parsed.locationProvider ?? null,
      clock_in_notes: parsed.notes?.trim() || null,
      source_channel: parsed.sourceChannel,
    })
    .select("*")
    .single();

  if (insertRes.error || !insertRes.data) {
    const isDuplicate = insertRes.error?.code === "23505";
    return {
      ok: false,
      statusCode: isDuplicate ? 409 : 500,
      message: isDuplicate
        ? "Sesi Absen Masuk hari ini sudah tercatat aktif."
        : insertRes.error?.message ?? "Gagal menyimpan absen masuk.",
    };
  }

  const recordView = mapRecordRow(insertRes.data as AttendanceRecordRow, outletMap);
  return {
    ok: true,
    message: `Absen Masuk berhasil di ${matchedLocation.name} (jarak ${distanceMeters} m).`,
    record: recordView,
  };
}

export async function performAttendanceClockOutForStaff(
  staff: AuthenticatedStaff,
  rawPayload: unknown,
  meta?: { ip?: string; device?: string }
): Promise<AttendanceMutationResult> {
  const reqMeta = meta?.ip && meta?.device ? { ip: meta.ip, device: meta.device } : await getServerRequestMeta();
  const now = new Date();
  const checked = await runAntiFakeGpsAndGeofenceChecks({
    staff,
    actionLabel: "CLOCK_OUT",
    rawPayload,
    ip: reqMeta.ip,
    device: reqMeta.device,
    now,
  });

  if (!checked.ok) {
    return checked.result;
  }

  const admin = createSupabaseAdminClient();
  const openRes = await admin
    .from("attendance_records")
    .select("*")
    .eq("user_id", staff.userId)
    .is("clock_out_at", null)
    .is("deleted_at", null)
    .order("clock_in_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!openRes.data) {
    return {
      ok: false,
      statusCode: 400,
      message: "Tidak ditemukan sesi Absen Masuk aktif untuk Absen Pulang.",
    };
  }

  const { parsed, matchedLocation, distanceMeters, outletMap } = checked;

  const updateRes = await admin
    .from("attendance_records")
    .update({
      clock_out_at: now.toISOString(),
      clock_out_location_id: matchedLocation.id,
      clock_out_location_name: matchedLocation.name,
      clock_out_lat: parsed.latitude,
      clock_out_lng: parsed.longitude,
      clock_out_distance_meters: distanceMeters,
      clock_out_accuracy_meters: parsed.locationAccuracy ?? null,
      clock_out_provider: parsed.locationProvider ?? null,
      clock_out_notes: parsed.notes?.trim() || null,
    })
    .eq("id", openRes.data.id)
    .is("clock_out_at", null)
    .select("*")
    .single();

  if (updateRes.error || !updateRes.data) {
    return {
      ok: false,
      statusCode: 500,
      message: updateRes.error?.message ?? "Gagal menyimpan absen pulang.",
    };
  }

  const recordView = mapRecordRow(updateRes.data as AttendanceRecordRow, outletMap);
  return {
    ok: true,
    message: `Absen Pulang berhasil di ${matchedLocation.name} (jarak ${distanceMeters} m, durasi ${recordView.durationLabel}).`,
    record: recordView,
  };
}

export async function saveAttendanceLocationForStaff(
  staff: AuthenticatedStaff,
  rawPayload: unknown
): Promise<AttendanceMutationResult> {
  const canManage =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "absensi_lokasi");
  if (!canManage) {
    return {
      ok: false,
      statusCode: 403,
      message: "Hanya Owner yang dapat mengelola lokasi & radius absensi.",
    };
  }

  const parsed = saveAttendanceLocationSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      statusCode: 400,
      message: parsed.error.issues[0]?.message ?? "Data lokasi absensi tidak valid.",
    };
  }

  const data = parsed.data;
  const admin = createSupabaseAdminClient();
  const { outletMap } = await loadOutletLookup(staff);

  let code = data.code?.trim().toUpperCase() || "";
  if (!code && !data.id) {
    const countRes = await admin
      .from("attendance_locations")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null);
    const nextNum = (countRes.count ?? 0) + 1;
    code = `LOC-${String(nextNum).padStart(3, "0")}`;
  }

  if (data.id) {
    const existing = await admin
      .from("attendance_locations")
      .select("*")
      .eq("id", data.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!existing.data) {
      return {
        ok: false,
        statusCode: 404,
        message: "Lokasi absensi tidak ditemukan.",
      };
    }

    const updatePayload = {
      outlet_id: data.outletId ?? null,
      ...(code ? { code } : {}),
      name: data.name.trim(),
      address: data.address?.trim() || null,
      latitude: data.latitude,
      longitude: data.longitude,
      radius_meters: data.radiusMeters,
      is_active: data.isActive,
    };

    const updRes = await admin
      .from("attendance_locations")
      .update(updatePayload)
      .eq("id", data.id)
      .select("*")
      .single();

    if (updRes.error || !updRes.data) {
      return {
        ok: false,
        statusCode: updRes.error?.code === "23505" ? 409 : 500,
        message:
          updRes.error?.code === "23505"
            ? `Kode lokasi ${code} sudah digunakan.`
            : updRes.error?.message ?? "Gagal memperbarui lokasi absensi.",
      };
    }

    return {
      ok: true,
      message: `Lokasi absensi "${data.name.trim()}" (radius ${data.radiusMeters} m) berhasil diperbarui.`,
      location: mapLocationRow(updRes.data as AttendanceLocationRow, outletMap),
    };
  }

  const insRes = await admin
    .from("attendance_locations")
    .insert({
      outlet_id: data.outletId ?? null,
      code,
      name: data.name.trim(),
      address: data.address?.trim() || null,
      latitude: data.latitude,
      longitude: data.longitude,
      radius_meters: data.radiusMeters,
      is_active: data.isActive,
      created_by: staff.userId,
    })
    .select("*")
    .single();

  if (insRes.error || !insRes.data) {
    if (isMissingAttendanceSchemaError(insRes.error)) {
      return {
        ok: false,
        statusCode: 503,
        message: "Tabel attendance_locations belum dimigrasi di database.",
      };
    }
    return {
      ok: false,
      statusCode: insRes.error?.code === "23505" ? 409 : 500,
      message:
        insRes.error?.code === "23505"
          ? `Kode lokasi ${code} sudah digunakan.`
          : insRes.error?.message ?? "Gagal menambahkan lokasi absensi.",
    };
  }

  return {
    ok: true,
    message: `Lokasi absensi "${data.name.trim()}" (radius ${data.radiusMeters} m) berhasil ditambahkan.`,
    location: mapLocationRow(insRes.data as AttendanceLocationRow, outletMap),
  };
}

export async function toggleAttendanceLocationActiveForStaff(
  staff: AuthenticatedStaff,
  locationId: string,
  isActive: boolean
): Promise<AttendanceMutationResult> {
  const canManage =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "absensi_lokasi");
  if (!canManage) {
    return {
      ok: false,
      statusCode: 403,
      message: "Hanya Owner yang dapat mengubah status lokasi absensi.",
    };
  }

  const admin = createSupabaseAdminClient();
  const updRes = await admin
    .from("attendance_locations")
    .update({ is_active: isActive })
    .eq("id", locationId)
    .is("deleted_at", null)
    .select("*")
    .maybeSingle();

  if (updRes.error || !updRes.data) {
    return {
      ok: false,
      statusCode: 404,
      message: updRes.error?.message ?? "Lokasi absensi tidak ditemukan.",
    };
  }

  const { outletMap } = await loadOutletLookup(staff);
  return {
    ok: true,
    message: isActive
      ? `Lokasi "${updRes.data.name}" diaktifkan.`
      : `Lokasi "${updRes.data.name}" dinonaktifkan.`,
    location: mapLocationRow(updRes.data as AttendanceLocationRow, outletMap),
  };
}

export async function softDeleteAttendanceLocationForStaff(
  staff: AuthenticatedStaff,
  locationId: string
): Promise<AttendanceMutationResult> {
  const canManage =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "absensi_lokasi");
  if (!canManage) {
    return {
      ok: false,
      statusCode: 403,
      message: "Hanya Owner yang dapat menghapus lokasi absensi.",
    };
  }

  const admin = createSupabaseAdminClient();
  const delRes = await admin
    .from("attendance_locations")
    .update({
      is_active: false,
      deleted_at: new Date().toISOString(),
    })
    .eq("id", locationId)
    .is("deleted_at", null)
    .select("id, name")
    .maybeSingle();

  if (delRes.error || !delRes.data) {
    return {
      ok: false,
      statusCode: 404,
      message: delRes.error?.message ?? "Lokasi absensi tidak ditemukan.",
    };
  }

  return {
    ok: true,
    message: `Lokasi absensi "${delRes.data.name}" berhasil dihapus.`,
  };
}

// ============================================================================
// SERVER ACTIONS KHUSUS HALAMAN WEB (/absensi)
// ============================================================================

export async function getAttendancePageDataAction(options?: {
  startDateYmd?: string;
  endDateYmd?: string;
  filterOutletId?: string | null;
}): Promise<AttendanceWorkspaceData> {
  const staff = await requireStaffRole(
    ["owner", "cashier", "warehouse", "kitchen", "waiter"],
    "absensi"
  );
  return getAttendanceWorkspaceDataForStaff(staff, options);
}

export async function clockInWebAction(
  payload: unknown
): Promise<AttendanceMutationResult> {
  const staff = await requireStaffRole(
    ["owner", "cashier", "warehouse", "kitchen", "waiter"],
    "absensi"
  );
  const res = await performAttendanceClockInForStaff(staff, payload);
  if (res.ok) {
    revalidatePath("/absensi");
  }
  return res;
}

export async function clockOutWebAction(
  payload: unknown
): Promise<AttendanceMutationResult> {
  const staff = await requireStaffRole(
    ["owner", "cashier", "warehouse", "kitchen", "waiter"],
    "absensi"
  );
  const res = await performAttendanceClockOutForStaff(staff, payload);
  if (res.ok) {
    revalidatePath("/absensi");
  }
  return res;
}

export async function saveAttendanceLocationWebAction(
  payload: unknown
): Promise<AttendanceMutationResult> {
  const staff = await requireStaffRole(["owner"], "absensi_lokasi");
  const res = await saveAttendanceLocationForStaff(staff, payload);
  if (res.ok) {
    revalidatePath("/absensi");
  }
  return res;
}

export async function toggleAttendanceLocationActiveWebAction(
  locationId: string,
  isActive: boolean
): Promise<AttendanceMutationResult> {
  const staff = await requireStaffRole(["owner"], "absensi_lokasi");
  const res = await toggleAttendanceLocationActiveForStaff(staff, locationId, isActive);
  if (res.ok) {
    revalidatePath("/absensi");
  }
  return res;
}

export async function deleteAttendanceLocationWebAction(
  locationId: string
): Promise<AttendanceMutationResult> {
  const staff = await requireStaffRole(["owner"], "absensi_lokasi");
  const res = await softDeleteAttendanceLocationForStaff(staff, locationId);
  if (res.ok) {
    revalidatePath("/absensi");
  }
  return res;
}
