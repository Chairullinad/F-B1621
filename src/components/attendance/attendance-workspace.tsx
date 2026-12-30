"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { calculateDistanceMeters } from "@/lib/attendance-gps";
import { ROLE_LABELS_ID } from "@/lib/auth";
import { formatDateTimeWIB, formatTimeWIB, formatWibDateShortHeading } from "@/lib/datetime";
import type { UserRole } from "@/lib/types/database";
import {
  clockInWebAction,
  clockOutWebAction,
  deleteAttendanceLocationWebAction,
  toggleAttendanceLocationActiveWebAction,
  type AttendanceLocationView,
  type AttendanceWorkspaceData,
} from "@/server/attendance";
import { AttendanceLocationModal } from "./attendance-location-modal";

type AttendanceTabKey = "presensi" | "lokasi" | "rekap";

interface BrowserGpsState {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  error: string | null;
  isLoading: boolean;
  updatedAt: number | null;
}

interface AttendanceWorkspaceProps {
  initialData: AttendanceWorkspaceData;
  initialTab: AttendanceTabKey;
}

export function AttendanceWorkspace({
  initialData,
  initialTab,
}: AttendanceWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AttendanceTabKey>(
    initialData.canManageLocations ? initialTab : "presensi"
  );
  const [notes, setNotes] = useState("");
  const [gpsRetryToken, setGpsRetryToken] = useState(0);
  const [gps, setGps] = useState<BrowserGpsState>({
    latitude: null,
    longitude: null,
    accuracy: null,
    error: null,
    isLoading: true,
    updatedAt: null,
  });

  const [isMutatingClock, startClockTransition] = useTransition();
  const [isMutatingLocation, startLocationTransition] = useTransition();
  const [pendingClockConfirm, setPendingClockConfirm] = useState<"in" | "out" | null>(null);
  const [clockResultPopup, setClockResultPopup] = useState<{
    ok: boolean;
    title: string;
    message: string;
    locationName?: string;
    distanceMeters?: number | null;
    durationLabel?: string;
  } | null>(null);

  // Modal Lokasi (Owner)
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<AttendanceLocationView | null>(
    null
  );

  // Filter Rekap (Owner)
  const [filterStartDate, setFilterStartDate] = useState(initialData.startDateYmd);
  const [filterEndDate, setFilterEndDate] = useState(initialData.endDateYmd);
  const [filterOutletId, setFilterOutletId] = useState("");
  const [searchStaff, setSearchStaff] = useState("");

  useEffect(() => {
    setFilterStartDate(initialData.startDateYmd);
    setFilterEndDate(initialData.endDateYmd);
  }, [initialData.startDateYmd, initialData.endDateYmd]);

  useEffect(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setGps({
        latitude: null,
        longitude: null,
        accuracy: null,
        error: "Browser tidak mendukung fitur Geolocation GPS.",
        isLoading: false,
        updatedAt: null,
      });
      return;
    }

    setGps((prev) => ({ ...prev, isLoading: true, error: null }));
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGps({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          error: null,
          isLoading: false,
          updatedAt: pos.timestamp || Date.now(),
        });
      },
      (err) => {
        let message = "Gagal mendapatkan sinyal GPS perangkat.";
        if (err.code === 1) {
          message = "Izin lokasi ditolak. Aktifkan izin lokasi di browser agar dapat absen.";
        } else if (err.code === 2) {
          message = "Sinyal lokasi tidak tersedia. Coba pindah ke area dengan sinyal lebih jelas.";
        } else if (err.code === 3) {
          message = "Waktu tunggu GPS habis. Tekan Muat Ulang GPS untuk mencoba kembali.";
        }
        setGps({
          latitude: null,
          longitude: null,
          accuracy: null,
          error: message,
          isLoading: false,
          updatedAt: null,
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [gpsRetryToken]);

  const gpsIntegrityWarning = useMemo(() => {
    if (gps.latitude === null || gps.longitude === null) return null;
    if (gps.latitude === 0 && gps.longitude === 0) {
      return "Koordinat GPS (0, 0) tidak valid. Aktifkan layanan lokasi asli perangkat.";
    }
    if (gps.accuracy !== null && gps.accuracy <= 0) {
      return "Telemetry akurasi GPS tidak valid (0 m). Pastikan Fake GPS tidak aktif.";
    }
    return null;
  }, [gps]);

  const locationDistances = useMemo(() => {
    if (gps.latitude === null || gps.longitude === null) return [];
    const lat = gps.latitude;
    const lng = gps.longitude;
    return initialData.activeLocations
      .map((loc) => {
        const dist = Math.round(
          calculateDistanceMeters(lat, lng, loc.latitude, loc.longitude)
        );
        return {
          ...loc,
          distanceMeters: dist,
          withinRadius: dist <= loc.radiusMeters,
        };
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
  }, [gps.latitude, gps.longitude, initialData.activeLocations]);

  const matchedLocation = locationDistances.find((l) => l.withinRadius) ?? null;
  const nearestLocation = locationDistances[0] ?? null;

  const canSubmitGpsClock =
    Boolean(gps.latitude !== null && gps.longitude !== null) &&
    !gps.error &&
    !gpsIntegrityWarning &&
    Boolean(matchedLocation) &&
    !initialData.schemaMissing;

  const handleOpenClockVerify = (type: "in" | "out") => {
    setGpsRetryToken((t) => t + 1);
    setPendingClockConfirm(type);
  };

  const handleConfirmClockAction = (type: "in" | "out") => {
    if (gps.latitude === null || gps.longitude === null) {
      toast.error("Koordinat GPS belum tersedia. Tekan Segarkan GPS.");
      return;
    }

    startClockTransition(async () => {
      const payload = {
        latitude: gps.latitude as number,
        longitude: gps.longitude as number,
        isMockLocation: false,
        locationAccuracy: gps.accuracy,
        locationProvider: "browser_geolocation",
        notes: notes.trim() || null,
        sourceChannel: "web" as const,
      };

      const res =
        type === "in"
          ? await clockInWebAction(payload)
          : await clockOutWebAction(payload);

      setPendingClockConfirm(null);
      if (res.ok) {
        toast.success(res.message);
        setNotes("");
        setClockResultPopup({
          ok: true,
          title: type === "in" ? "Absen Masuk Berhasil" : "Absen Pulang Berhasil",
          message: res.message,
          locationName:
            type === "in"
              ? res.record?.clockInLocationName
              : res.record?.clockOutLocationName ?? res.record?.clockInLocationName,
          distanceMeters:
            type === "in"
              ? res.record?.clockInDistanceMeters ?? null
              : res.record?.clockOutDistanceMeters ?? null,
          durationLabel: type === "out" ? res.record?.durationLabel : undefined,
        });
        router.refresh();
      } else {
        toast.error(res.message);
        setClockResultPopup({
          ok: false,
          title: res.isSecurityBlocked
            ? "Ditolak Sistem Anti-Fake GPS"
            : type === "in"
              ? "Absen Masuk Gagal"
              : "Absen Pulang Gagal",
          message: res.message,
        });
        if (res.isSecurityBlocked) {
          router.refresh();
        }
      }
    });
  };

  const handleApplyRekapFilter = () => {
    const params = new URLSearchParams();
    params.set("tab", "rekap");
    params.set("startDate", filterStartDate);
    params.set("endDate", filterEndDate);
    if (filterOutletId) params.set("outletId", filterOutletId);
    router.push(`/absensi?${params.toString()}`);
  };

  const filteredTeamRecords = useMemo(() => {
    const q = searchStaff.trim().toLowerCase();
    if (!q) return initialData.teamRecords;
    return initialData.teamRecords.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(q) ||
        r.clockInLocationName.toLowerCase().includes(q)
    );
  }, [initialData.teamRecords, searchStaff]);

  const roleLabel =
    ROLE_LABELS_ID[initialData.currentUser.role as UserRole] ??
    initialData.currentUser.role;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      {/* Header Halaman */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Absensi Karyawan GPS
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {initialData.currentUser.fullName} ({roleLabel}) ·{" "}
            {formatWibDateShortHeading(initialData.todayWibDate)} · Verifikasi GPS Murni & Anti-Fake GPS
          </p>
        </div>

        {initialData.canManageLocations && (
          <button
            type="button"
            onClick={() => {
              setEditingLocation(null);
              setLocationModalOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-xs hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Tambah Lokasi Absensi
          </button>
        )}
      </div>

      {initialData.schemaMissing && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">Database Absensi Belum Dimigrasi</p>
            <p className="mt-0.5 text-xs">{initialData.schemaMessage}</p>
          </div>
        </div>
      )}

      {/* Sub-Tab Navigasi */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setActiveTab("presensi")}
          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
            activeTab === "presensi"
              ? "bg-slate-900 text-white dark:bg-blue-600"
              : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          }`}
        >
          <MapPin className="h-4 w-4" />
          Presensi GPS Saya
        </button>

        {initialData.canManageLocations && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab("lokasi")}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
                activeTab === "lokasi"
                  ? "bg-slate-900 text-white dark:bg-blue-600"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <MapPin className="h-4 w-4" />
              Lokasi & Radius ({initialData.allLocations.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("rekap")}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
                activeTab === "rekap"
                  ? "bg-slate-900 text-white dark:bg-blue-600"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Users className="h-4 w-4" />
              Rekap & Keamanan GPS
              {initialData.securityLogs.length > 0 && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                  {initialData.securityLogs.length}
                </span>
              )}
            </button>
          </>
        )}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: PRESENSI GPS SAYA                                             */}
      {/* ==================================================================== */}
      {activeTab === "presensi" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Panel Kiri: Sensor GPS & Tombol Absen */}
          <div className="space-y-4 lg:col-span-7">
            {/* Status Presensi Hari Ini */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Status Kehadiran Hari Ini
                </span>
                {initialData.activeOpenSession ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Clock className="h-3.5 w-3.5" />
                    Sedang Bekerja (Masuk{" "}
                    {formatTimeWIB(initialData.activeOpenSession.clockInAt)})
                  </span>
                ) : initialData.todayCompletedSession ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Selesai Hari Ini ({initialData.todayCompletedSession.durationLabel})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    Belum Absen Masuk
                  </span>
                )}
              </div>

              {/* Status Sensor GPS */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {gpsIntegrityWarning || gps.error ? (
                      <ShieldAlert className="h-5 w-5 text-red-600" />
                    ) : gps.isLoading ? (
                      <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                    ) : (
                      <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    )}
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {gps.isLoading
                          ? "Mencari Sinyal GPS Akurat..."
                          : gps.error
                            ? "GPS Tidak Tersedia"
                            : gpsIntegrityWarning
                              ? "Anomali GPS Terdeteksi"
                              : matchedLocation
                                ? `Di Dalam Radius (${matchedLocation.name})`
                                : "Di Luar Radius Lokasi"}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {gps.latitude !== null && gps.longitude !== null
                          ? `Koordinat: ${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)} · Akurasi ±${Math.round(gps.accuracy ?? 0)} m`
                          : gps.error ?? "Aktifkan GPS berakurasi tinggi pada perangkat Anda."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGpsRetryToken((t) => t + 1)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Segarkan GPS
                  </button>
                </div>

                {gpsIntegrityWarning && (
                  <p className="mt-2.5 rounded-lg bg-red-100 p-2.5 text-xs font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                    {gpsIntegrityWarning}
                  </p>
                )}

                {nearestLocation && (
                  <div
                    className={`mt-3 flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold ${
                      matchedLocation
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                        : "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200"
                    }`}
                  >
                    <span>
                      Lokasi terdekat: <strong>{nearestLocation.name}</strong>
                    </span>
                    <span>
                      Jarak {nearestLocation.distanceMeters} m / batas{" "}
                      {nearestLocation.radiusMeters} m
                    </span>
                  </div>
                )}

                {initialData.activeLocations.length === 0 && !initialData.schemaMissing && (
                  <p className="mt-3 rounded-lg bg-amber-100 p-2.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                    Owner belum menambahkan titik lokasi absensi aktif untuk cabang ini.
                  </p>
                )}
              </div>

              {/* Catatan & Tombol Clock-In / Clock-Out */}
              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Catatan Kehadiran (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={250}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Shift pagi kasir / lembur closing"
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>

                {initialData.activeOpenSession ? (
                  <button
                    type="button"
                    disabled={initialData.schemaMissing || isMutatingClock}
                    onClick={() => handleOpenClockVerify("out")}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-bold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isMutatingClock ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogOut className="h-4 w-4" />
                    )}
                    Absen Pulang Sekarang (GPS)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={initialData.schemaMissing || isMutatingClock}
                    onClick={() => handleOpenClockVerify("in")}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isMutatingClock ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogIn className="h-4 w-4" />
                    )}
                    Absen Masuk Sekarang (GPS)
                  </button>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  * Sistem melakukan proteksi Anti-Fake GPS (validasi mock provider, selisih jaringan & perpindahan koordinat mustahil). Absensi tidak memerlukan selfie/face recognition.
                </p>
              </div>
            </div>

            {/* Daftar Lokasi Terdaftar untuk Staf */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Daftar Titik Lokasi Absen Cabang Ini ({initialData.activeLocations.length})
              </h3>
              <div className="mt-3 space-y-2">
                {locationDistances.length > 0 ? (
                  locationDistances.map((loc) => (
                    <div
                      key={loc.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {loc.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {loc.outletName ?? "Semua Cabang"} · Radius max {loc.radiusMeters} m
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          loc.withinRadius
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {loc.distanceMeters} m
                      </span>
                    </div>
                  ))
                ) : initialData.activeLocations.length > 0 ? (
                  initialData.activeLocations.map((loc) => (
                    <div
                      key={loc.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {loc.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Radius {loc.radiusMeters} m · {loc.outletName ?? "Semua Cabang"}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada lokasi aktif.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Panel Kanan: Riwayat Absensi Saya */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Riwayat Absensi Saya
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              40 catatan presensi terbaru Anda (waktu WIB).
            </p>

            <div className="mt-4 space-y-3">
              {initialData.myRecords.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Belum ada riwayat absensi GPS.
                </p>
              ) : (
                initialData.myRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {formatWibDateShortHeading(rec.attendanceDate)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          rec.clockOutAt
                            ? "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                            : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        }`}
                      >
                        {rec.durationLabel}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                        <p className="text-[10px] font-bold uppercase text-emerald-600">
                          Masuk
                        </p>
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {formatTimeWIB(rec.clockInAt)}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.clockInLocationName} ({rec.clockInDistanceMeters} m)
                        </p>
                      </div>
                      <div className="rounded-lg bg-white p-2 dark:bg-slate-900">
                        <p className="text-[10px] font-bold uppercase text-amber-600">
                          Pulang
                        </p>
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {rec.clockOutAt ? formatTimeWIB(rec.clockOutAt) : "Belum pulang"}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.clockOutLocationName
                            ? `${rec.clockOutLocationName} (${rec.clockOutDistanceMeters ?? 0} m)`
                            : "-"}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2 (OWNER): LOKASI & RADIUS ABSENSI                               */}
      {/* ==================================================================== */}
      {activeTab === "lokasi" && initialData.canManageLocations && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {initialData.allLocations.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
              <MapPin className="mx-auto h-10 w-10 text-slate-400" />
              <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-100">
                Belum Ada Lokasi Absensi Terdaftar
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tambahkan minimal satu titik lokasi restoran/kafe dan radius agar karyawan bisa absen GPS.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingLocation(null);
                  setLocationModalOpen(true);
                }}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Tambah Lokasi Pertama
              </button>
            </div>
          ) : (
            initialData.allLocations.map((loc) => (
              <div
                key={loc.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] font-bold text-slate-400">
                        {loc.code} · {loc.outletName ?? "Semua Cabang"}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {loc.name}
                      </h3>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        loc.isActive
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {loc.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>

                  {loc.address && (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                      {loc.address}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      Radius: {loc.radiusMeters} meter
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {loc.latitude.toFixed(6)}, {loc.longitude.toFixed(6)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isMutatingLocation}
                    onClick={() => {
                      setEditingLocation(loc);
                      setLocationModalOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>

                  <button
                    type="button"
                    disabled={isMutatingLocation}
                    onClick={() => {
                      startLocationTransition(async () => {
                        const res = await toggleAttendanceLocationActiveWebAction(
                          loc.id,
                          !loc.isActive
                        );
                        if (res.ok) {
                          toast.success(res.message);
                          router.refresh();
                        } else {
                          toast.error(res.message);
                        }
                      });
                    }}
                    className="min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {loc.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </button>

                  <button
                    type="button"
                    disabled={isMutatingLocation}
                    onClick={() => {
                      startLocationTransition(async () => {
                        const res = await deleteAttendanceLocationWebAction(loc.id);
                        if (res.ok) {
                          toast.success(res.message);
                          router.refresh();
                        } else {
                          toast.error(res.message);
                        }
                      });
                    }}
                    className="ml-auto inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3 (OWNER): REKAP KEHADIRAN KARYAWAN & LOG ANTI-FAKE GPS          */}
      {/* ==================================================================== */}
      {activeTab === "rekap" && initialData.canManageLocations && (
        <div className="space-y-5">
          {/* Filter Rekap */}
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Dari Tanggal
              </label>
              <input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Sampai Tanggal
              </label>
              <input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Cabang
              </label>
              <select
                value={filterOutletId}
                onChange={(e) => setFilterOutletId(e.target.value)}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Semua Cabang</option>
                {initialData.outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[180px] flex-1">
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Cari Karyawan
              </label>
              <input
                type="text"
                value={searchStaff}
                onChange={(e) => setSearchStaff(e.target.value)}
                placeholder="Nama staf atau lokasi..."
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={handleApplyRekapFilter}
              className="h-10 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700"
            >
              Terapkan
            </button>
          </div>

          {/* Tabel Rekap Kehadiran */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Absen Masuk</th>
                  <th className="px-4 py-3">Absen Pulang</th>
                  <th className="px-4 py-3">Durasi</th>
                  <th className="px-4 py-3">Perangkat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTeamRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada data absensi pada rentang tanggal yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredTeamRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {rec.employeeName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ROLE_LABELS_ID[rec.employeeRole as UserRole] ?? rec.employeeRole}
                          {rec.outletName ? ` · ${rec.outletName}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {formatWibDateShortHeading(rec.attendanceDate)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-emerald-700 dark:text-emerald-300">
                          {formatTimeWIB(rec.clockInAt)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {rec.clockInLocationName} ({rec.clockInDistanceMeters} m)
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {rec.clockOutAt ? (
                          <>
                            <p className="font-bold text-slate-900 dark:text-slate-100">
                              {formatTimeWIB(rec.clockOutAt)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rec.clockOutLocationName} ({rec.clockOutDistanceMeters ?? 0} m)
                            </p>
                          </>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            Belum pulang
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">
                        {rec.durationLabel}
                      </td>
                      <td className="px-4 py-3 uppercase text-slate-500 dark:text-slate-400">
                        {rec.sourceChannel}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Log Keamanan Anti-Fake GPS */}
          <div className="rounded-2xl border border-red-200 bg-white p-5 dark:border-red-900/60 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-red-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Log Percobaan Fake GPS / Anomali Lokasi Diblokir ({initialData.securityLogs.length})
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Setiap upaya absen menggunakan Mock Location, Fake GPS, drift jaringan &gt; 5 km, atau perpindahan lokasi mustahil otomatis diblokir dan dicatat ke audit log.
            </p>

            <div className="mt-3 space-y-2">
              {initialData.securityLogs.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                  Aman — belum ada percobaan Fake GPS yang tercatat.
                </p>
              ) : (
                initialData.securityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-red-100 bg-red-50/50 p-3 text-xs dark:border-red-900/40 dark:bg-red-950/20"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-red-800 dark:text-red-300">
                        {log.employeeName ?? log.userId ?? "Staf"} ({log.role})
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateTimeWIB(log.createdAt)} · IP: {log.ip}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                      {log.reason}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Koordinat: {log.latitude ?? "-"}, {log.longitude ?? "-"} · Provider:{" "}
                      {log.provider ?? "-"} · Drift:{" "}
                      {log.driftMeters !== null ? `${log.driftMeters} m` : "-"}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <AttendanceLocationModal
        open={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        location={editingLocation}
        outlets={initialData.outlets}
        defaultOutletId={initialData.currentUser.activeOutletId}
        onSaved={() => router.refresh()}
      />

      {/* Popup Verifikasi Lokasi Sebelum Absen Masuk / Pulang */}
      {pendingClockConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              {canSubmitGpsClock && matchedLocation ? (
                <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              ) : (
                <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
              )}
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Verifikasi Lokasi{" "}
                  {pendingClockConfirm === "out" ? "Absen Pulang" : "Absen Masuk"}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {canSubmitGpsClock && matchedLocation
                    ? `Apakah lokasi ${pendingClockConfirm === "out" ? "Absen Pulang" : "Absen Masuk"} di bawah ini sudah betul?`
                    : "Periksa kesesuaian lokasi GPS & radius cabang sebelum mengirim absensi."}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Status Radius
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    canSubmitGpsClock && matchedLocation
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
                  }`}
                >
                  {canSubmitGpsClock && matchedLocation
                    ? "LOKASI SUDAH BETUL"
                    : gpsIntegrityWarning
                      ? "ANOMALI GPS"
                      : gps.error
                        ? "GPS BELUM SIAP"
                        : "DI LUAR RADIUS"}
                </span>
              </div>

              {nearestLocation && (
                <p className="text-slate-700 dark:text-slate-200">
                  Titik Terdekat: <strong>{nearestLocation.name}</strong> ({nearestLocation.distanceMeters} m / batas{" "}
                  {nearestLocation.radiusMeters} m)
                </p>
              )}

              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {gps.latitude !== null && gps.longitude !== null
                  ? `Koordinat: ${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)} (±${Math.round(gps.accuracy ?? 0)} m)`
                  : gps.error ?? "Mengambil koordinat GPS..."}
              </p>

              {gpsIntegrityWarning && (
                <p className="rounded-lg bg-red-100 p-2 font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                  {gpsIntegrityWarning}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={gps.isLoading || isMutatingClock}
                onClick={() => setGpsRetryToken((t) => t + 1)}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${gps.isLoading ? "animate-spin" : ""}`} />
                {gps.isLoading ? "Memperbarui Sinyal GPS..." : "Cek Ulang GPS"}
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isMutatingClock}
                  onClick={() => setPendingClockConfirm(null)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!canSubmitGpsClock || isMutatingClock || gps.isLoading}
                  onClick={() => handleConfirmClockAction(pendingClockConfirm)}
                  className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                    pendingClockConfirm === "out"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {isMutatingClock
                    ? "Menyimpan..."
                    : pendingClockConfirm === "out"
                      ? "Benar, Absen Pulang"
                      : "Benar, Absen Masuk"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup Hasil Setelah Absen Masuk / Pulang */}
      {clockResultPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
              {clockResultPopup.ok ? (
                <CheckCircle2 className="h-7 w-7 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-7 w-7 text-red-600" />
              )}
            </div>
            <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-slate-100">
              {clockResultPopup.title}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {clockResultPopup.message}
            </p>
            {(clockResultPopup.locationName || clockResultPopup.durationLabel) && (
              <div className="mt-3 rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                {clockResultPopup.locationName && (
                  <p>
                    Titik Lokasi: <strong>{clockResultPopup.locationName}</strong>
                  </p>
                )}
                {clockResultPopup.distanceMeters !== null &&
                  clockResultPopup.distanceMeters !== undefined && (
                    <p>Jarak GPS: {clockResultPopup.distanceMeters} m</p>
                  )}
                {clockResultPopup.durationLabel && (
                  <p>Durasi Shift: {clockResultPopup.durationLabel}</p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => setClockResultPopup(null)}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
