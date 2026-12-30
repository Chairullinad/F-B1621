import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sanitizeCustomPermissions } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/lib/types/database";
import {
  buildMobileModulePermissions,
  createMobileSupabaseAuthClient,
  extractRequestIpAndDevice,
  loadActiveMobileOutlets,
} from "@/server/mobile-api-auth";

const loginSchema = z.object({
  email: z.string().trim().min(1, "Email wajib diisi.").email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi minimal 6 karakter."),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Input login tidak valid.",
      },
      { status: 400 }
    );
  }

  const { email, password } = parsed.data;
  const { ip, device } = extractRequestIpAndDevice(request);
  const supabase = createMobileSupabaseAuthClient();
  const admin = createSupabaseAdminClient();

  const { data: signInData, error: signInErr } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (signInErr || !signInData.user || !signInData.session) {
    await admin.from("audit_logs").insert({
      outlet_id: null,
      user_id: null,
      role: "unauthenticated",
      device,
      ip,
      action: "auth.login_failed",
      entity: "auth",
      entity_id: email.toLowerCase(),
      before: null,
      after: { email: email.toLowerCase(), source: "mobile_kmp" },
      reason: signInErr?.message ?? "Email atau kata sandi salah",
      prev_hash: "",
      hash: "",
    });

    return NextResponse.json(
      { ok: false, message: "Email atau kata sandi salah. Silakan periksa kembali." },
      { status: 401 }
    );
  }

  let profile: {
    id: string;
    outlet_id: string;
    full_name: string;
    role: string;
    is_active: boolean;
    deleted_at: string | null;
    custom_permissions?: unknown;
  } | null = null;

  const firstRes = await admin
    .from("profiles")
    .select(
      "id, outlet_id, full_name, role, is_active, deleted_at, custom_permissions"
    )
    .eq("id", signInData.user.id)
    .maybeSingle();

  if (firstRes.error && firstRes.error.message.includes("custom_permissions")) {
    const fallback = await admin
      .from("profiles")
      .select("id, outlet_id, full_name, role, is_active, deleted_at")
      .eq("id", signInData.user.id)
      .maybeSingle();
    profile = fallback.data;
  } else {
    profile = firstRes.data;
  }

  if (!profile || profile.deleted_at !== null || !profile.is_active) {
    return NextResponse.json(
      {
        ok: false,
        message: "Akun staf tidak aktif atau belum terdaftar pada outlet.",
      },
      { status: 403 }
    );
  }

  const role = profile.role as UserRole;
  const customPermissions = sanitizeCustomPermissions(profile.custom_permissions);
  const assignedOutletId = String(profile.outlet_id);
  const outlets = await loadActiveMobileOutlets({
    role,
    outletId: assignedOutletId,
  });
  const defaultOutlet =
    outlets.find((o) => o.id === assignedOutletId) ?? outlets[0];
  const activeOutletId = defaultOutlet?.id ?? assignedOutletId;
  const activeOutletName = defaultOutlet?.name ?? "1621 GROUP";
  const activeOutletLogoUrl = defaultOutlet?.logoUrl ?? null;
  const permissions = buildMobileModulePermissions({ role, customPermissions });

  await admin.from("audit_logs").insert({
    outlet_id: assignedOutletId,
    user_id: String(profile.id),
    role,
    device,
    ip,
    action: "auth.login_success",
    entity: "auth",
    entity_id: String(profile.id),
    before: null,
    after: {
      email: email.toLowerCase(),
      full_name: profile.full_name,
      role,
      source: "mobile_kmp",
    },
    reason: null,
    prev_hash: "",
    hash: "",
  });

  return NextResponse.json({
    ok: true,
    message: `Selamat datang, ${profile.full_name}.`,
    accessToken: signInData.session.access_token,
    refreshToken: signInData.session.refresh_token,
    expiresAt: signInData.session.expires_at ?? null,
    user: {
      userId: String(profile.id),
      email: signInData.user.email ?? email.toLowerCase(),
      fullName: String(profile.full_name),
      role,
      assignedOutletId,
    },
    activeOutletId,
    activeOutletName,
    activeOutletLogoUrl,
    outlets,
    permissions,
  });
}
