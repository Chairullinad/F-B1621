import "server-only";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { hasUserPermission, sanitizeCustomPermissions } from "@/lib/auth";
import {
  buildMobileModulePermissions,
  type MobileModulePermissions,
} from "@/lib/mobile-permissions";
import { runWithApiStaffContext } from "@/lib/supabase/api-staff-context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PermissionKey, UserRole } from "@/lib/types/database";
import type { AuthenticatedStaff } from "@/server/auth";

export { buildMobileModulePermissions, type MobileModulePermissions };

export function createMobileSupabaseAuthClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY wajib diatur."
    );
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function extractRequestIpAndDevice(request: NextRequest): {
  ip: string;
  device: string;
} {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip =
    (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ??
    request.headers.get("x-real-ip") ??
    "127.0.0.1";
  const device = request.headers.get("user-agent") ?? "fnb1621-kmp-android";
  return { ip, device };
}

export async function loadActiveMobileOutlets(
  staff: Pick<AuthenticatedStaff, "role" | "outletId">
): Promise<Array<{ id: string; name: string; logoUrl: string | null }>> {
  const admin = createSupabaseAdminClient();
  const query = admin
    .from("outlets")
    .select("id, name, logo_url")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  const res =
    staff.role === "owner"
      ? await query
      : await query.eq("id", staff.outletId);

  return (res.data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    logoUrl:
      typeof row.logo_url === "string" && row.logo_url.trim().length > 0
        ? row.logo_url.trim()
        : null,
  }));
}

export async function resolveMobileApiStaff(
  request: NextRequest,
  options?: {
    allowedRoles?: ReadonlyArray<UserRole>;
    requiredPermission?: PermissionKey;
  }
): Promise<
  | { ok: true; staff: AuthenticatedStaff }
  | { ok: false; response: NextResponse }
> {
  const authHeader = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match?.[1]?.trim();

  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: "Token autentikasi tidak ditemukan." },
        { status: 401 }
      ),
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  const authUser = userData?.user;

  if (userErr || !authUser) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          message: "Sesi login sudah berakhir. Silakan login ulang.",
        },
        { status: 401 }
      ),
    };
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
    .eq("id", authUser.id)
    .maybeSingle();

  if (
    firstRes.error &&
    firstRes.error.message.includes("custom_permissions")
  ) {
    const fallback = await admin
      .from("profiles")
      .select("id, outlet_id, full_name, role, is_active, deleted_at")
      .eq("id", authUser.id)
      .maybeSingle();
    profile = fallback.data;
  } else {
    profile = firstRes.data;
  }

  if (!profile || profile.deleted_at !== null || !profile.is_active) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          message: "Akun staf tidak aktif atau tidak terdaftar.",
        },
        { status: 403 }
      ),
    };
  }

  const role = profile.role as UserRole;
  const customPermissions = sanitizeCustomPermissions(
    profile.custom_permissions
  );
  const assignedOutletId = String(profile.outlet_id);
  let resolvedOutletId = assignedOutletId;
  let selectedOutletId: string | null =
    role === "owner" ? null : assignedOutletId;

  const requestedOutletHeader =
    request.headers.get("x-outlet-id")?.trim() ||
    request.nextUrl.searchParams.get("outletId")?.trim() ||
    "";

  if (role === "owner" && requestedOutletHeader) {
    const { data: outletRow } = await admin
      .from("outlets")
      .select("id")
      .eq("id", requestedOutletHeader)
      .is("deleted_at", null)
      .maybeSingle();

    if (outletRow) {
      resolvedOutletId = String(outletRow.id);
      selectedOutletId = resolvedOutletId;
    }
  }

  const staff: AuthenticatedStaff = {
    userId: String(profile.id),
    email: authUser.email ?? "",
    outletId: resolvedOutletId,
    selectedOutletId,
    fullName: String(profile.full_name),
    role,
    customPermissions,
    isActive: Boolean(profile.is_active),
  };

  if (options?.allowedRoles) {
    if (options.requiredPermission !== undefined) {
      if (
        !hasUserPermission(
          staff.role,
          staff.customPermissions,
          options.requiredPermission
        )
      ) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              ok: false,
              message: "Anda tidak memiliki izin akses untuk fitur ini.",
            },
            { status: 403 }
          ),
        };
      }
    } else if (!options.allowedRoles.includes(staff.role)) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            message: "Role Anda tidak memiliki izin akses untuk fitur ini.",
          },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true, staff };
}

export async function withMobileApiStaff(
  request: NextRequest,
  options:
    | {
        allowedRoles?: ReadonlyArray<UserRole>;
        requiredPermission?: PermissionKey;
      }
    | undefined,
  handler: (staff: AuthenticatedStaff) => Promise<NextResponse>
): Promise<NextResponse> {
  const resolved = await resolveMobileApiStaff(request, options);
  if (!resolved.ok) {
    return resolved.response;
  }

  return runWithApiStaffContext(resolved.staff, () => handler(resolved.staff));
}
