export interface ResolvedSmtpConfig {
  configured: true;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface UnconfiguredSmtpResult {
  configured: false;
  reason: string;
}

export type SmtpConfigResolution = ResolvedSmtpConfig | UnconfiguredSmtpResult;

/**
 * Membaca dan memvalidasi konfigurasi SMTP dari environment variables.
 * Default diarahkan ke smtp.gmail.com (port 465 SSL) agar langsung siap dipakai
 * dengan Gmail + App Password tanpa perlu domain khusus.
 */
export function resolveSmtpConfig(
  env: Record<string, string | undefined> = process.env
): SmtpConfigResolution {
  const user = env.SMTP_USER?.trim() ?? "";
  const pass = env.SMTP_PASS?.trim() ?? "";

  if (!user || !pass) {
    return {
      configured: false,
      reason:
        "SMTP belum dikonfigurasi di server. Isi SMTP_USER dan SMTP_PASS (App Password Gmail) di .env.local / environment server.",
    };
  }

  const host = env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const parsedPort = Number.parseInt(env.SMTP_PORT?.trim() ?? "", 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;

  const rawSecure = env.SMTP_SECURE?.trim().toLowerCase();
  const secure =
    rawSecure === "true"
      ? true
      : rawSecure === "false"
        ? false
        : port === 465;

  const from = env.EMAIL_FROM?.trim() || `f&b1621 POS <${user}>`;

  return {
    configured: true,
    host,
    port,
    secure,
    user,
    pass,
    from,
  };
}
