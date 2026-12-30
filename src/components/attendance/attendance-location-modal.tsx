"use client";

import React, { useEffect, useState, useTransition } from "react";
import { Compass, ExternalLink, Loader2, MapPin, Navigation, X } from "lucide-react";
import { toast } from "sonner";
import {
  ATTENDANCE_RADIUS_PRESETS,
  parseGoogleMapsCoordinates,
} from "@/lib/attendance-gps";
import {
  saveAttendanceLocationWebAction,
  type AttendanceLocationView,
} from "@/server/attendance";

interface AttendanceLocationModalProps {
  open: boolean;
  onClose: () => void;
  location: AttendanceLocationView | null;
  outlets: Array<{ id: string; name: string }>;
  defaultOutletId: string | null;
  onSaved: () => void;
}

export function AttendanceLocationModal({
  open,
  onClose,
  location,
  outlets,
  defaultOutletId,
  onSaved,
}: AttendanceLocationModalProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [outletId, setOutletId] = useState<string>("");
  const [address, setAddress] = useState("");
  const [latitudeStr, setLatitudeStr] = useState("-6.200000");
  const [longitudeStr, setLongitudeStr] = useState("106.816666");
  const [radiusMetersStr, setRadiusMetersStr] = useState("100");
  const [isActive, setIsActive] = useState(true);
  const [mapsUrlInput, setMapsUrlInput] = useState("");
  const [isFetchingGps, setIsFetchingGps] = useState(false);
  const [isSaving, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    if (location) {
      setName(location.name);
      setCode(location.code);
      setOutletId(location.outletId ?? "");
      setAddress(location.address ?? "");
      setLatitudeStr(String(location.latitude));
      setLongitudeStr(String(location.longitude));
      setRadiusMetersStr(String(location.radiusMeters));
      setIsActive(location.isActive);
      setMapsUrlInput("");
    } else {
      setName("");
      setCode("");
      setOutletId(defaultOutletId ?? "");
      setAddress("");
      setLatitudeStr("-7.536064");
      setLongitudeStr("110.594414");
      setRadiusMetersStr("100");
      setIsActive(true);
      setMapsUrlInput("");
    }
  }, [open, location, defaultOutletId]);

  if (!open) return null;

  const parsedLat = Number(latitudeStr);
  const parsedLng = Number(longitudeStr);
  const parsedRadius = Number(radiusMetersStr);
  const hasValidCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const handleUseCurrentGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Browser Anda tidak mendukung akses GPS.");
      return;
    }
    setIsFetchingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitudeStr(pos.coords.latitude.toFixed(6));
        setLongitudeStr(pos.coords.longitude.toFixed(6));
        setIsFetchingGps(false);
        toast.success(
          `Koordinat GPS saat ini diambil (akurasi ±${Math.round(pos.coords.accuracy)} m).`
        );
      },
      (err) => {
        setIsFetchingGps(false);
        toast.error(
          err.code === 1
            ? "Izin lokasi ditolak di browser. Aktifkan izin lokasi lalu coba lagi."
            : "Gagal mengambil lokasi GPS perangkat saat ini."
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleExtractFromMaps = () => {
    const parsed = parseGoogleMapsCoordinates(mapsUrlInput);
    if (!parsed) {
      toast.error(
        'Format koordinat/link tidak dikenali. Contoh valid: https://maps.google.com/?q=-6.200000,106.816666 atau "-6.200000, 106.816666".'
      );
      return;
    }
    setLatitudeStr(String(parsed.latitude));
    setLongitudeStr(String(parsed.longitude));
    toast.success("Koordinat berhasil diekstrak.");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasValidCoords) {
      toast.error("Latitude atau Longitude tidak valid.");
      return;
    }
    if (!Number.isInteger(parsedRadius) || parsedRadius < 10 || parsedRadius > 5000) {
      toast.error("Radius absensi harus bilangan bulat antara 10 sampai 5.000 meter.");
      return;
    }

    startTransition(async () => {
      const res = await saveAttendanceLocationWebAction({
        id: location?.id,
        outletId: outletId || null,
        code: code.trim() || undefined,
        name: name.trim(),
        address: address.trim() || null,
        latitude: parsedLat,
        longitude: parsedLng,
        radiusMeters: parsedRadius,
        isActive,
      });

      if (res.ok) {
        toast.success(res.message);
        onSaved();
        onClose();
      } else {
        toast.error(res.message);
      }
    });
  };

  const delta = 0.003;
  const osmEmbedUrl = hasValidCoords
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${parsedLng - delta}%2C${parsedLat - delta}%2C${parsedLng + delta}%2C${parsedLat + delta}&layer=mapnik&marker=${parsedLat}%2C${parsedLng}`
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {location ? "Edit Lokasi Absensi" : "Tambah Lokasi Absensi GPS"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tentukan titik koordinat dan radius geofencing tempat karyawan boleh absen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nama Lokasi *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mis. Latte Space Pusat"
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Cabang Terkait
              </label>
              <select
                value={outletId}
                onChange={(e) => setOutletId(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Semua Cabang (Lintas Outlet)</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Kode Lokasi (Opsional)
              </label>
              <input
                type="text"
                maxLength={32}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Otomatis LOC-001"
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm uppercase text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Alamat / Patokan
              </label>
              <input
                type="text"
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Contoh No. 123, Jakarta"
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Ambil Koordinat Cepat */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Compass className="h-4 w-4 text-blue-600" />
                Penentuan Titik Koordinat GPS
              </span>
              <button
                type="button"
                onClick={handleUseCurrentGps}
                disabled={isFetchingGps}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isFetchingGps ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Navigation className="h-3.5 w-3.5" />
                )}
                Ambil GPS Saat Ini
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={mapsUrlInput}
                onChange={(e) => setMapsUrlInput(e.target.value)}
                placeholder='Tempel link Google Maps atau "-7.536064, 110.594414"'
                className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleExtractFromMaps}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Ekstrak Koordinat
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Latitude *
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={latitudeStr}
                  onChange={(e) => setLatitudeStr(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Longitude *
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={longitudeStr}
                  onChange={(e) => setLongitudeStr(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Radius & Status Aktif */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Radius Geofence Diizinkan (Meter) *
              </label>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                {Number.isFinite(parsedRadius) ? `${parsedRadius} m` : "-"}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              {ATTENDANCE_RADIUS_PRESETS.map((preset) => {
                const selected = parsedRadius === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRadiusMetersStr(String(preset))}
                    className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold transition ${
                      selected
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {preset} m
                  </button>
                );
              })}
              <input
                type="number"
                min={10}
                max={5000}
                value={radiusMetersStr}
                onChange={(e) => setRadiusMetersStr(e.target.value)}
                className="h-9 w-28 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                placeholder="10 - 5000"
              />
            </div>

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Lokasi aktif dan boleh digunakan karyawan untuk absen
            </label>
          </div>

          {/* Pratinjau OpenStreetMap */}
          {osmEmbedUrl && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Pratinjau Titik Koordinat</span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${parsedLat},${parsedLng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Buka di Google Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <iframe
                  title="Pratinjau Peta Lokasi Absensi"
                  src={osmEmbedUrl}
                  className="h-48 w-full border-0"
                  loading="lazy"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {location ? "Simpan Perubahan" : "Simpan Lokasi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
