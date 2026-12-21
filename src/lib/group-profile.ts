import {
  OUTLET_CHART_FALLBACK_PALETTE,
  parseLandingBanners,
  sanitizeActionLinkUrl,
  stripUnwantedBrandSlogan,
} from "./outlets.ts";

export type CoreBranchKey = "lattespace" | "kaiteki" | "saiko" | "other";

export interface GroupProfileBranchView {
  id: string;
  branchKey: CoreBranchKey;
  name: string;
  categoryLabel: string;
  description: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  whatsappUrl: string | null;
  instagramHandle: string | null;
  instagramUrl: string | null;
  linktreeUrl: string | null;
  mapsUrl: string | null;
  operatingHours: string;
  logoUrl: string;
  coverImageUrl: string;
  themeColor: string;
  qrisEnabled: boolean;
  orderExpiryMinutes: number;
  taxEnabled: boolean;
  serviceEnabled: boolean;
  reservationUrl: string | null;
  partnershipUrl: string | null;
  feedbackUrl: string | null;
  isActive: boolean;
  isSyncedFromDb: boolean;
}

export interface GroupProfileHighlight {
  label: string;
  value: string;
  description: string;
}

export interface GroupProfileStandard {
  title: string;
  description: string;
}

export interface GroupProfilePageData {
  groupName: string;
  tagline: string;
  summary: string;
  branches: GroupProfileBranchView[];
  highlights: ReadonlyArray<GroupProfileHighlight>;
  standards: ReadonlyArray<GroupProfileStandard>;
  source: "database" | "fallback";
}

interface CoreBranchPreset {
  key: Exclude<CoreBranchKey, "other">;
  defaultId: string;
  defaultName: string;
  categoryLabel: string;
  fallbackDescription: string;
  fallbackTagline: string;
  fallbackAddress: string;
  fallbackPhone: string | null;
  instagramHandle: string | null;
  instagramUrl: string | null;
  linktreeUrl: string | null;
  fallbackCoverImageUrl: string;
  fallbackThemeColor: string;
  sortRank: number;
}

const SEED_PLACEHOLDER_ADDRESS_REGEX = /^jl\.?\s*merdeka\s*no\.?\s*1621/i;

const CORE_BRANCH_PRESETS: ReadonlyArray<CoreBranchPreset> = [
  {
    key: "lattespace",
    defaultId: "fallback-lattespace",
    defaultName: "LATTESPACE",
    categoryLabel: "Coffee & Beverage Space",
    fallbackDescription:
      "Ruang kopi modern dan minuman signature dengan suasana nyaman untuk bersantai, bekerja, maupun berkumpul.",
    fallbackTagline: "Ruang nyaman menikmati racikan kopi & sajian pilihan.",
    fallbackAddress:
      "Jl. Tentara Pelajar, Area Sawah/Kebun, Metuk, Kec. Mojosongo, Kabupaten Boyolali, Jawa Tengah 57322",
    fallbackPhone: "0882-0030-49722",
    instagramHandle: "@lattespaceboyolali",
    instagramUrl: "https://www.instagram.com/lattespaceboyolali/",
    linktreeUrl: "https://linktr.ee/lattespaceboyolali",
    fallbackCoverImageUrl: "/images/login-bg-cafe.jpg",
    fallbackThemeColor: "#1E88E5",
    sortRank: 1,
  },
  {
    key: "kaiteki",
    defaultId: "fallback-kaiteki",
    defaultName: "KAITEKI RAMEN",
    categoryLabel: "Japanese Ramen & Comfort Dining",
    fallbackDescription:
      "Sajian ramen otentik, rice bowl, dan hidangan pendamping hangat dengan cita rasa Jepang yang konsisten.",
    fallbackTagline: "Kehangatan kuah ramen & kenyamanan bersantap setiap hari.",
    fallbackAddress:
      "Jaringan Cabang 1621F&B Group — Area Boyolali / Solo Raya (alamat lengkap mengikuti Setting Outlet POS)",
    fallbackPhone: null,
    instagramHandle: null,
    instagramUrl: null,
    linktreeUrl: null,
    fallbackCoverImageUrl: "/images/login-bg-japanese.jpg",
    fallbackThemeColor: "#059669",
    sortRank: 2,
  },
  {
    key: "saiko",
    defaultId: "fallback-saiko",
    defaultName: "SAIKO RAMEN",
    categoryLabel: "Japanese Ramen & Signature Bowl",
    fallbackDescription:
      "Ramen kaya rempah dengan pilihan kaldu signature, topping daging premium, dan sajian khas Jepang.",
    fallbackTagline: "Racikan kaldu berani dan menu signature andalan 1621F&B Group.",
    fallbackAddress:
      "Sidorejo, Metuk, Kec. Mojosongo, Kabupaten Boyolali, Jawa Tengah 57322",
    fallbackPhone: "0821-3670-1163",
    instagramHandle: "@saikoramenbyl",
    instagramUrl: "https://www.instagram.com/saikoramenbyl/",
    linktreeUrl: null,
    fallbackCoverImageUrl: "/menu/saiko-ramen/ultimate-saikoro-ramen.jpg",
    fallbackThemeColor: "#DC2626",
    sortRank: 3,
  },
];

const DEFAULT_FALLBACK_HEX_REGEX = /^#[0-9a-f]{6}$/i;

export function normalizeBranchKey(name: string): CoreBranchKey {
  const lower = name.trim().toLowerCase();
  if (lower.includes("latte")) return "lattespace";
  if (lower.includes("kaiteki")) return "kaiteki";
  if (lower.includes("saiko") || lower.includes("seiko")) return "saiko";
  return "other";
}

export function buildWhatsAppUrlFromPhone(phone: string | null | undefined): string | null {
  if (typeof phone !== "string") return null;
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return null;

  let normalized = digits;
  if (normalized.startsWith("+")) {
    normalized = normalized.slice(1);
  } else if (normalized.startsWith("0")) {
    normalized = `62${normalized.slice(1)}`;
  }

  if (!/^\d{9,16}$/.test(normalized)) {
    return null;
  }
  return `https://wa.me/${normalized}`;
}

export function buildGoogleMapsSearchUrl(
  branchName: string,
  address: string | null | undefined
): string | null {
  if (typeof address !== "string") return null;
  const trimmed = address.trim();
  if (!trimmed) return null;
  if (
    trimmed.toLowerCase().includes("mengikuti setting outlet pos") ||
    trimmed.toLowerCase().includes("diatur pada profil outlet")
  ) {
    return null;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${branchName} ${trimmed}`
  )}`;
}

function resolveValidHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (DEFAULT_FALLBACK_HEX_REGEX.test(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

function resolveSafePublicImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/")
  ) {
    return trimmed;
  }
  return null;
}

function getPresetByKey(key: CoreBranchKey): CoreBranchPreset | null {
  if (key === "other") return null;
  return CORE_BRANCH_PRESETS.find((item) => item.key === key) ?? null;
}

function resolveBranchAddress(
  branchKey: CoreBranchKey,
  rawAddress: string | null,
  preset: CoreBranchPreset | null
): string | null {
  if (rawAddress) {
    if (
      branchKey === "lattespace" &&
      SEED_PLACEHOLDER_ADDRESS_REGEX.test(rawAddress) &&
      preset
    ) {
      return preset.fallbackAddress;
    }
    return rawAddress;
  }
  return preset?.fallbackAddress ?? null;
}

export function mapPublicOutletRowToBranchView(
  raw: Record<string, unknown>,
  fallbackIndex = 0
): GroupProfileBranchView {
  const name =
    typeof raw.name === "string" && raw.name.trim().length > 0
      ? raw.name.trim()
      : "Cabang 1621F&B Group";
  const branchKey = normalizeBranchKey(name);
  const preset = getPresetByKey(branchKey);

  const rawDescription = stripUnwantedBrandSlogan(
    typeof raw.description === "string" ? raw.description : null
  );
  const rawTagline = stripUnwantedBrandSlogan(
    typeof raw.landing_tagline === "string" ? raw.landing_tagline : null
  );
  const rawAddress =
    typeof raw.address === "string" && raw.address.trim().length > 0
      ? raw.address.trim()
      : null;
  const rawPhone =
    typeof raw.phone === "string" && raw.phone.trim().length > 0
      ? raw.phone.trim()
      : null;
  const rawOperatingHours =
    typeof raw.operating_hours === "string" && raw.operating_hours.trim().length > 0
      ? raw.operating_hours.trim()
      : "08.00 - 22.00 WIB";

  const parsedBanners = parseLandingBanners(
    raw.landing_banners,
    raw.cover_banner_url
  );
  const firstBannerUrl = resolveSafePublicImageUrl(parsedBanners[0]?.imageUrl);
  const fallbackPaletteColor =
    OUTLET_CHART_FALLBACK_PALETTE[
      fallbackIndex % OUTLET_CHART_FALLBACK_PALETTE.length
    ] ?? "#1E88E5";

  const expiryRaw = Number(raw.order_expiry_minutes ?? 15);
  const orderExpiryMinutes =
    Number.isFinite(expiryRaw) && expiryRaw > 0 ? Math.round(expiryRaw) : 15;

  const resolvedAddress = resolveBranchAddress(branchKey, rawAddress, preset);
  const resolvedPhone = rawPhone ?? preset?.fallbackPhone ?? null;
  const reservationUrl =
    sanitizeActionLinkUrl(raw.reservation_url) ??
    sanitizeActionLinkUrl(preset?.linktreeUrl);

  return {
    id: String(raw.id ?? preset?.defaultId ?? `outlet-${fallbackIndex + 1}`),
    branchKey,
    name,
    categoryLabel: preset?.categoryLabel ?? "Culinary & Hospitality",
    description:
      rawDescription ??
      preset?.fallbackDescription ??
      "Gerai kuliner di bawah ekosistem layanan 1621F&B Group.",
    tagline: rawTagline ?? preset?.fallbackTagline ?? null,
    address: resolvedAddress,
    phone: resolvedPhone,
    whatsappUrl: buildWhatsAppUrlFromPhone(resolvedPhone),
    instagramHandle: preset?.instagramHandle ?? null,
    instagramUrl: sanitizeActionLinkUrl(preset?.instagramUrl),
    linktreeUrl: sanitizeActionLinkUrl(preset?.linktreeUrl),
    mapsUrl: buildGoogleMapsSearchUrl(name, resolvedAddress),
    operatingHours: rawOperatingHours,
    logoUrl:
      resolveSafePublicImageUrl(raw.logo_url) ?? "/logo-1621group-stacked.png",
    coverImageUrl:
      firstBannerUrl ??
      preset?.fallbackCoverImageUrl ??
      "/images/login-bg-food.jpg",
    themeColor: resolveValidHexColor(
      raw.theme_color,
      preset?.fallbackThemeColor ?? fallbackPaletteColor
    ),
    qrisEnabled: raw.qris_enabled !== false,
    orderExpiryMinutes,
    taxEnabled: Boolean(raw.tax_enabled),
    serviceEnabled: Boolean(raw.service_enabled),
    reservationUrl,
    partnershipUrl: sanitizeActionLinkUrl(raw.partnership_url),
    feedbackUrl: sanitizeActionLinkUrl(raw.feedback_url),
    isActive: raw.deleted_at == null && raw.is_active !== false,
    isSyncedFromDb: true,
  };
}

function makeFallbackBranchView(preset: CoreBranchPreset): GroupProfileBranchView {
  return {
    id: preset.defaultId,
    branchKey: preset.key,
    name: preset.defaultName,
    categoryLabel: preset.categoryLabel,
    description: preset.fallbackDescription,
    tagline: preset.fallbackTagline,
    address: preset.fallbackAddress,
    phone: preset.fallbackPhone,
    whatsappUrl: buildWhatsAppUrlFromPhone(preset.fallbackPhone),
    instagramHandle: preset.instagramHandle,
    instagramUrl: sanitizeActionLinkUrl(preset.instagramUrl),
    linktreeUrl: sanitizeActionLinkUrl(preset.linktreeUrl),
    mapsUrl: buildGoogleMapsSearchUrl(preset.defaultName, preset.fallbackAddress),
    operatingHours: "08.00 - 22.00 WIB",
    logoUrl: "/logo-1621group-stacked.png",
    coverImageUrl: preset.fallbackCoverImageUrl,
    themeColor: preset.fallbackThemeColor,
    qrisEnabled: true,
    orderExpiryMinutes: 15,
    taxEnabled: false,
    serviceEnabled: false,
    reservationUrl: sanitizeActionLinkUrl(preset.linktreeUrl),
    partnershipUrl: null,
    feedbackUrl: null,
    isActive: true,
    isSyncedFromDb: false,
  };
}

function getBranchSortRank(branch: GroupProfileBranchView): number {
  const preset = getPresetByKey(branch.branchKey);
  return preset?.sortRank ?? 99;
}

/**
 * Menyusun daftar cabang publik untuk Profil 1621F&B Group berdasarkan data database POS.
 * - Jika database sudah berisi cabang aktif, seluruh cabang aktif ditampilkan (diurutkan dengan
 *   prioritas Latte Space -> Kaiteki -> Saiko, lalu cabang tambahan bila ada).
 * - Jika database lokal belum memiliki 3 cabang utama (mis. fresh seed), preset yang belum
 *   terwakili dilengkapi otomatis agar profil 3 cabang tetap utuh tanpa menduplikasi data DB.
 */
export function buildGroupProfileBranches(
  rawRows: ReadonlyArray<Record<string, unknown>>
): {
  branches: GroupProfileBranchView[];
  source: "database" | "fallback";
} {
  const activeRows = rawRows.filter(
    (row) => row.deleted_at == null && row.is_active !== false
  );

  if (activeRows.length === 0) {
    return {
      branches: CORE_BRANCH_PRESETS.map((preset) =>
        makeFallbackBranchView(preset)
      ),
      source: "fallback",
    };
  }

  const mapped = activeRows.map((row, idx) =>
    mapPublicOutletRowToBranchView(row, idx)
  );

  const representedKeys = new Set<CoreBranchKey>(
    mapped.map((item) => item.branchKey)
  );

  const combined = [...mapped];
  if (combined.length < 3) {
    for (const preset of CORE_BRANCH_PRESETS) {
      if (!representedKeys.has(preset.key)) {
        combined.push(makeFallbackBranchView(preset));
      }
    }
  }

  combined.sort((a, b) => {
    const rankDiff = getBranchSortRank(a) - getBranchSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name, "id");
  });

  return {
    branches: combined,
    source: "database",
  };
}

export const GROUP_PROFILE_HIGHLIGHTS: ReadonlyArray<GroupProfileHighlight> = [
  {
    label: "Ekosistem Brand",
    value: "3 Cabang Utama",
    description: "LATTESPACE, KAITEKI RAMEN, dan SAIKO RAMEN terhubung terpusat.",
  },
  {
    label: "Self-Order Meja",
    value: "Scan QR Tanpa Login",
    description: "Pelanggan langsung memesan dari meja dan memantau status real-time.",
  },
  {
    label: "Pembayaran Resmi",
    value: "QRIS & Tunai Kasir",
    description: "Nominal pas dengan verifikasi kasir dan struk digital terstandar.",
  },
  {
    label: "Operasional Dapur",
    value: "Standar Resep & Mutu",
    description: "Kontrol stok bahan baku, higienitas, dan waktu saji terukur.",
  },
];

export const GROUP_PROFILE_STANDARDS: ReadonlyArray<GroupProfileStandard> = [
  {
    title: "Pemesanan Cepat dari Meja",
    description:
      "Setiap meja dilengkapi kode QR unik untuk memilih menu, menulis catatan dapur, dan memilih pembayaran QRIS di meja maupun Tunai di kasir.",
  },
  {
    title: "Transparansi Harga & Tagihan",
    description:
      "Total tagihan, komponen pajak atau service charge (bila berlaku pada cabang terkait), serta waktu tunggu terhitung otomatis di sistem server POS.",
  },
  {
    title: "Pelacakan Pesanan Real-Time",
    description:
      "Setelah pembayaran terverifikasi kasir, pesanan langsung masuk layar dapur hingga siap diantar ke meja Anda dengan status yang terbarui langsung.",
  },
];
