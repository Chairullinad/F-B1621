import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createMobileSupabaseAuthClient } from "@/server/mobile-api-auth";

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(10, "Refresh token tidak valid."),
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

  const parsed = refreshSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Refresh token tidak valid.",
      },
      { status: 400 }
    );
  }

  const supabase = createMobileSupabaseAuthClient();
  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: parsed.data.refreshToken,
  });

  if (error || !data.session) {
    return NextResponse.json(
      {
        ok: false,
        message: "Sesi sudah habis. Silakan login kembali.",
      },
      { status: 401 }
    );
  }

  return NextResponse.json({
    ok: true,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at ?? null,
  });
}
