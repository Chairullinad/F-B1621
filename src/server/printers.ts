"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDefaultRouteForUser, hasUserPermission } from "@/lib/auth";
import {
  filterVisibleOutletsForStaff,
  resolveScopedReportOutletScope,
  resolveWritableOutletId,
} from "@/lib/outlets";
import { mapPrinterStationRow, type PrinterStationView } from "@/lib/printers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/lib/types/database";
import {
  getCurrentStaffSession,
  type ActionResult,
  type AuthenticatedStaff,
} from "@/server/auth";

export interface PrinterSettingsPageData {
  staff: {
    userId: string;
    fullName: string;
    role: UserRole;
    outletId: string;
    canManageStations: boolean;
  };
  selectedOutletId: string;
  outlets: Array<{ id: string; name: string }>;
  stations: PrinterStationView[];
  migrationMissing: boolean;
}

const printerStationPayloadSchema = z.object({
  outletId: z.string().uuid("Cabang tujuan tidak valid.").optional(),
  stationName: z
    .string()
    .trim()
    .min(2, "Nama station minimal 2 karakter.")
    .max(60, "Nama station maksimal 60 karakter."),
  stationRole: z.enum(["cashier", "bar", "kitchen", "checker"]),
  printTemplate: z.enum(["standard", "compact"]).default("standard"),
  paperSize: z.enum(["58mm", "80mm"]).default("58mm"),
  btDeviceId: z.string().trim().max(200).nullable().optional(),
  btDeviceName: z.string().trim().max(120).nullable().optional(),
  isActive: z.boolean().default(true),
});

const updatePrinterStationSchema = printerStationPayloadSchema.extend({
  id: z.string().uuid("ID printer tidak valid."),
});

const bindBluetoothSchema = z.object({
  stationId: z.string().uuid("ID printer tidak valid."),
  btDeviceId: z.string().trim().max(200).nullable(),
  btDeviceName: z.string().trim().max(120).nullable(),
});

async function requirePrinterViewer(): Promise<AuthenticatedStaff> {
  const staff = await getCurrentStaffSession();
  if (!staff) {
    redirect("/login");
  }

  const canView =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "pengaturan") ||
    hasUserPermission(staff.role, staff.customPermissions, "kasir");

  if (!canView) {
    redirect(getDefaultRouteForUser(staff.role, staff.customPermissions));
  }

  return staff;
}

async function requirePrinterManager(): Promise<AuthenticatedStaff> {
  const staff = await getCurrentStaffSession();
  if (!staff) {
    redirect("/login");
  }

  const canManage =
    staff.role === "owner" ||
    hasUserPermission(staff.role, staff.customPermissions, "pengaturan") ||
    hasUserPermission(staff.role, staff.customPermissions, "kasir");

  if (!canManage) {
    redirect(getDefaultRouteForUser(staff.role, staff.customPermissions));
  }

  return staff;
}

async function applyPrinterAuditContext(
  staff: AuthenticatedStaff,
  reason: string
) {
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    hdrs.get("x-real-ip") ??
    "127.0.0.1";
  const device = hdrs.get("user-agent") ?? "printer-settings";

  const admin = createSupabaseAdminClient();
  await admin.rpc("set_audit_context", {
    p_user_id: staff.userId,
    p_role: staff.role,
    p_device: device,
    p_ip: ip,
    p_reason: reason,
  });

  return admin;
}

function isMissingPrinterTableError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("printer_stations") &&
    (lower.includes("does not exist") ||
      lower.includes("schema cache") ||
      lower.includes("relation"))
  );
}

function revalidatePrinterRelatedPaths(): void {
  revalidatePath("/dashboard/printer");
  revalidatePath("/kasir");
  revalidatePath("/order-manual");
  revalidatePath("/dapur");
  revalidatePath("/struk", "layout");
}

/**
 * Mengambil data halaman Pengaturan Printer.
 * Owner dapat melihat semua cabang; non-owner selalu terkunci pada cabang tugasnya.
 */
export async function getPrinterSettingsPageData(params?: {
  outletId?: string;
}): Promise<PrinterSettingsPageData> {
  const staff = await requirePrinterViewer();
  const admin = createSupabaseAdminClient();
  const isOwner = staff.role === "owner";
  const canManageStations =
    isOwner ||
    hasUserPermission(staff.role, staff.customPermissions, "pengaturan") ||
    hasUserPermission(staff.role, staff.customPermissions, "kasir");

  const outletsBase = admin
    .from("outlets")
    .select("id, name")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  const outletsRes = isOwner
    ? await outletsBase
    : await outletsBase.eq("id", staff.outletId);

  const rawOutlets = (outletsRes.data ?? []).map((o) => ({
    id: String(o.id),
    name: String(o.name),
  }));
  const outletNameMap = new Map(rawOutlets.map((o) => [o.id, o.name]));

  const visibleOutlets = filterVisibleOutletsForStaff(
    staff.role,
    staff.outletId,
    rawOutlets
  );

  const { selectedOutletId } = resolveScopedReportOutletScope({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
    requestedOutletId: params?.outletId,
    outlets: visibleOutlets,
  });

  let stationsQuery = admin
    .from("printer_stations")
    .select("*")
    .order("created_at", { ascending: true });

  if (!isOwner) {
    stationsQuery = stationsQuery.eq("outlet_id", staff.outletId);
  } else if (selectedOutletId !== "ALL") {
    stationsQuery = stationsQuery.eq("outlet_id", selectedOutletId);
  }

  const stationsRes = await stationsQuery;

  if (stationsRes.error && isMissingPrinterTableError(stationsRes.error.message)) {
    return {
      staff: {
        userId: staff.userId,
        fullName: staff.fullName,
        role: staff.role,
        outletId: staff.outletId,
        canManageStations,
      },
      selectedOutletId,
      outlets: visibleOutlets,
      stations: [],
      migrationMissing: true,
    };
  }

  const stations = ((stationsRes.data ?? []) as Array<Record<string, unknown>>).map(
    (row) => mapPrinterStationRow(row, outletNameMap)
  );

  return {
    staff: {
      userId: staff.userId,
      fullName: staff.fullName,
      role: staff.role,
      outletId: staff.outletId,
      canManageStations,
    },
    selectedOutletId,
    outlets: visibleOutlets,
    stations,
    migrationMissing: false,
  };
}

/**
 * Mengambil seluruh station printer aktif untuk 1 outlet (dipakai halaman /struk/[orderId]).
 */
export async function getActivePrinterStationsForOutlet(
  outletId: string
): Promise<PrinterStationView[]> {
  const parsedId = z.string().uuid().safeParse(outletId);
  if (!parsedId.success) return [];

  const admin = createSupabaseAdminClient();
  const [{ data: outletRow }, stationsRes] = await Promise.all([
    admin
      .from("outlets")
      .select("id, name")
      .eq("id", parsedId.data)
      .maybeSingle(),
    admin
      .from("printer_stations")
      .select("*")
      .eq("outlet_id", parsedId.data)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("station_role", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (stationsRes.error) {
    return [];
  }

  const outletNameMap = new Map<string, string>();
  if (outletRow) {
    outletNameMap.set(String(outletRow.id), String(outletRow.name));
  }

  return ((stationsRes.data ?? []) as Array<Record<string, unknown>>).map((row) =>
    mapPrinterStationRow(row, outletNameMap)
  );
}

/**
 * Menambahkan station printer baru (Kasir / Dapur / Checker).
 */
export async function createPrinterStationAction(
  rawInput: z.input<typeof printerStationPayloadSchema>
): Promise<ActionResult & { stationId?: string }> {
  const parsed = printerStationPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data printer tidak valid.",
    };
  }

  const staff = await requirePrinterManager();
  const targetOutletId = resolveWritableOutletId({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
    requestedOutletId: parsed.data.outletId,
  });

  if (!targetOutletId) {
    return {
      ok: false,
      message: "Anda tidak memiliki izin menambah printer di cabang lain.",
    };
  }

  const admin = await applyPrinterAuditContext(
    staff,
    `Tambah pengaturan printer: ${parsed.data.stationName}`
  );

  const { data: outletExists } = await admin
    .from("outlets")
    .select("id, name")
    .eq("id", targetOutletId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!outletExists) {
    return { ok: false, message: "Cabang outlet tidak ditemukan." };
  }

  let insertPayload = {
    outlet_id: targetOutletId,
    station_name: parsed.data.stationName,
    station_role: parsed.data.stationRole,
    print_template: parsed.data.printTemplate,
    paper_size: parsed.data.paperSize,
    bt_device_id: parsed.data.btDeviceId ?? null,
    bt_device_name: parsed.data.btDeviceName ?? null,
    is_active: parsed.data.isActive,
  };

  let { data: inserted, error } = await admin
    .from("printer_stations")
    .insert(insertPayload)
    .select("id")
    .single();

  // Fallback aman bila migration 'bar' belum dijalankan di instance Supabase
  if (
    error &&
    parsed.data.stationRole === "bar" &&
    error.message.toLowerCase().includes("station_role")
  ) {
    insertPayload = { ...insertPayload, station_role: "checker" };
    const retry = await admin
      .from("printer_stations")
      .insert(insertPayload)
      .select("id")
      .single();
    inserted = retry.data;
    error = retry.error;
  }

  if (error || !inserted) {
    return {
      ok: false,
      message: `Gagal menyimpan pengaturan printer: ${error?.message ?? "tidak diketahui"}`,
    };
  }

  revalidatePrinterRelatedPaths();
  return {
    ok: true,
    stationId: String(inserted.id),
    message: `Printer "${parsed.data.stationName}" di ${outletExists.name} berhasil disimpan.`,
  };
}

/**
 * Memperbarui pengaturan station printer yang sudah ada.
 */
export async function updatePrinterStationAction(
  rawInput: z.input<typeof updatePrinterStationSchema>
): Promise<ActionResult> {
  const parsed = updatePrinterStationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data pembaruan printer tidak valid.",
    };
  }

  const staff = await requirePrinterManager();
  const targetOutletId = resolveWritableOutletId({
    role: staff.role,
    assignedOutletId: staff.outletId,
    selectedOutletId: staff.selectedOutletId,
    requestedOutletId: parsed.data.outletId,
  });

  if (!targetOutletId) {
    return {
      ok: false,
      message: "Anda tidak memiliki izin mengubah printer cabang lain.",
    };
  }

  const admin = await applyPrinterAuditContext(
    staff,
    `Pembaruan pengaturan printer: ${parsed.data.stationName}`
  );

  const buildUpdateQuery = (roleToSave: typeof parsed.data.stationRole) => {
    let q = admin
      .from("printer_stations")
      .update({
        outlet_id: targetOutletId,
        station_name: parsed.data.stationName,
        station_role: roleToSave,
        print_template: parsed.data.printTemplate,
        paper_size: parsed.data.paperSize,
        bt_device_id: parsed.data.btDeviceId ?? null,
        bt_device_name: parsed.data.btDeviceName ?? null,
        is_active: parsed.data.isActive,
        updated_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.id)
      .is("deleted_at", null);
    if (staff.role !== "owner") {
      q = q.eq("outlet_id", staff.outletId);
    }
    return q.select("id").maybeSingle();
  };

  let { data: updated, error } = await buildUpdateQuery(parsed.data.stationRole);

  if (
    error &&
    parsed.data.stationRole === "bar" &&
    error.message.toLowerCase().includes("station_role")
  ) {
    const retry = await buildUpdateQuery("checker");
    updated = retry.data;
    error = retry.error;
  }

  if (error) {
    return {
      ok: false,
      message: `Gagal memperbarui printer: ${error.message}`,
    };
  }
  if (!updated) {
    return { ok: false, message: "Printer tidak ditemukan." };
  }

  revalidatePrinterRelatedPaths();
  return {
    ok: true,
    message: `Pengaturan printer "${parsed.data.stationName}" berhasil diperbarui.`,
  };
}

/**
 * Mengarsipkan (soft-delete) station printer.
 */
export async function archivePrinterStationAction(rawInput: {
  id: string;
}): Promise<ActionResult> {
  const parsedId = z.string().uuid("ID printer tidak valid.").safeParse(rawInput.id);
  if (!parsedId.success) {
    return { ok: false, message: "ID printer tidak valid." };
  }

  const staff = await requirePrinterManager();
  const admin = await applyPrinterAuditContext(
    staff,
    "Arsipkan (soft-delete) pengaturan printer"
  );

  let query = admin
    .from("printer_stations")
    .update({
      is_active: false,
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsedId.data)
    .is("deleted_at", null);

  if (staff.role !== "owner") {
    query = query.eq("outlet_id", staff.outletId);
  }

  const { data: archived, error } = await query
    .select("id, station_name")
    .maybeSingle();

  if (error) {
    return { ok: false, message: `Gagal mengarsipkan printer: ${error.message}` };
  }
  if (!archived) {
    return { ok: false, message: "Printer tidak ditemukan atau sudah diarsipkan." };
  }

  revalidatePrinterRelatedPaths();
  return {
    ok: true,
    message: `Printer "${archived.station_name}" dipindahkan ke Arsip.`,
  };
}

/**
 * Memulihkan station printer dari Arsip.
 */
export async function restorePrinterStationAction(rawInput: {
  id: string;
}): Promise<ActionResult> {
  const parsedId = z.string().uuid("ID printer tidak valid.").safeParse(rawInput.id);
  if (!parsedId.success) {
    return { ok: false, message: "ID printer tidak valid." };
  }

  const staff = await requirePrinterManager();
  const admin = await applyPrinterAuditContext(
    staff,
    "Pulihkan pengaturan printer dari Arsip"
  );

  let query = admin
    .from("printer_stations")
    .update({
      is_active: true,
      deleted_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsedId.data);

  if (staff.role !== "owner") {
    query = query.eq("outlet_id", staff.outletId);
  }

  const { data: restored, error } = await query
    .select("id, station_name")
    .maybeSingle();

  if (error) {
    return { ok: false, message: `Gagal memulihkan printer: ${error.message}` };
  }
  if (!restored) {
    return { ok: false, message: "Printer tidak ditemukan." };
  }

  revalidatePrinterRelatedPaths();
  return {
    ok: true,
    message: `Printer "${restored.station_name}" diaktifkan kembali.`,
  };
}

/**
 * Mengikat / melepas perangkat Bluetooth fisik ke station printer tertentu.
 * Dapat dilakukan oleh Owner, staf izin `pengaturan`, maupun Kasir di cabangnya sendiri.
 */
export async function bindPrinterBluetoothDeviceAction(
  rawInput: z.input<typeof bindBluetoothSchema>
): Promise<ActionResult> {
  const parsed = bindBluetoothSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data Bluetooth tidak valid.",
    };
  }

  const staff = await requirePrinterViewer();
  const admin = await applyPrinterAuditContext(
    staff,
    parsed.data.btDeviceId
      ? `Pairing printer Bluetooth ${parsed.data.btDeviceName ?? parsed.data.btDeviceId}`
      : "Melepas tautan printer Bluetooth"
  );

  let query = admin
    .from("printer_stations")
    .update({
      bt_device_id: parsed.data.btDeviceId,
      bt_device_name: parsed.data.btDeviceName,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.stationId)
    .is("deleted_at", null);

  if (staff.role !== "owner") {
    query = query.eq("outlet_id", staff.outletId);
  }

  const { data: updated, error } = await query
    .select("id, station_name")
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      message: `Gagal menyimpan perangkat Bluetooth: ${error.message}`,
    };
  }
  if (!updated) {
    return {
      ok: false,
      message: "Station printer tidak ditemukan di cabang Anda.",
    };
  }

  revalidatePrinterRelatedPaths();
  return {
    ok: true,
    message: parsed.data.btDeviceId
      ? `Bluetooth "${parsed.data.btDeviceName ?? "Printer"}" tersimpan untuk station ${updated.station_name}.`
      : `Tautan Bluetooth untuk station ${updated.station_name} dilepas.`,
  };
}
