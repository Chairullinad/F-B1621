import "server-only";

import { unstable_cache } from "next/cache";
import type { StaffActionTarget } from "@/components/profile/public-profile-shell";
import { getDefaultRouteForUser } from "@/lib/auth";
import {
  buildGroupProfileBranches,
  GROUP_PROFILE_HIGHLIGHTS,
  GROUP_PROFILE_STANDARDS,
  type GroupProfilePageData,
} from "@/lib/group-profile";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentStaffSession } from "@/server/auth";
import { OUTLET_CATALOG_GLOBAL_TAG } from "@/server/outlet-catalog-cache";

const PUBLIC_OUTLET_FULL_COLUMNS = [
  "id",
  "name",
  "address",
  "phone",
  "description",
  "logo_url",
  "theme_color",
  "is_active",
  "order_expiry_minutes",
  "tax_enabled",
  "service_enabled",
  "qris_enabled",
  "operating_hours",
  "landing_tagline",
  "landing_banners",
  "cover_banner_url",
  "partnership_url",
  "reservation_url",
  "feedback_url",
  "created_at",
  "deleted_at",
].join(", ");

const PUBLIC_OUTLET_CORE_COLUMNS = [
  "id",
  "name",
  "address",
  "order_expiry_minutes",
  "tax_enabled",
  "service_enabled",
  "qris_enabled",
  "created_at",
  "deleted_at",
].join(", ");

async function fetchPublicOutletRowsSafe(): Promise<Record<string, unknown>[]> {
  try {
    const admin = createSupabaseAdminClient();
    const fullRes = await admin
      .from("outlets")
      .select(PUBLIC_OUTLET_FULL_COLUMNS)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });

    if (!fullRes.error && Array.isArray(fullRes.data)) {
      return fullRes.data as unknown as Record<string, unknown>[];
    }

    const coreRes = await admin
      .from("outlets")
      .select(PUBLIC_OUTLET_CORE_COLUMNS)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });

    if (!coreRes.error && Array.isArray(coreRes.data)) {
      return coreRes.data as unknown as Record<string, unknown>[];
    }

    return [];
  } catch {
    return [];
  }
}

const getCachedPublicGroupProfileData = unstable_cache(
  async (): Promise<GroupProfilePageData> => {
    const rawRows = await fetchPublicOutletRowsSafe();
    const { branches, source } = buildGroupProfileBranches(rawRows);

    return {
      groupName: "1621F&B Group",
      tagline: "Satu Grup Kuliner, Tiga Pengalaman Rasa yang Terintegrasi",
      summary:
        "1621F&B Group menaungi jaringan kafe dan restoran modern dengan layanan pemesanan QR meja, pembayaran terverifikasi kasir, serta kontrol mutu dapur dan bahan baku yang terstandarisasi di seluruh cabang.",
      branches,
      highlights: GROUP_PROFILE_HIGHLIGHTS,
      standards: GROUP_PROFILE_STANDARDS,
      source,
    };
  },
  ["public_group_profile_v1"],
  {
    revalidate: 60,
    tags: ["sidebar_outlets", OUTLET_CATALOG_GLOBAL_TAG, "group_profile"],
  }
);

/**
 * Mengambil data profil publik 1621F&B Group dan 3 cabangnya tanpa mengekspos field sensitif
 * (seperti payload QRIS statis, kata sandi WiFi, token meja, ataupun data transaksi internal).
 */
export async function getPublicGroupProfileData(): Promise<GroupProfilePageData> {
  return getCachedPublicGroupProfileData();
}

/**
 * Mengambil data profil publik grup sekaligus target aksi tombol staf di navbar
 * secara seragam untuk seluruh halaman publik (/, /faq, /ketentuan-refund, /syarat-ketentuan, /kontak).
 */
export async function getPublicProfileShellContext(): Promise<{
  profileData: GroupProfilePageData;
  staffAction: StaffActionTarget;
}> {
  const [profileData, session] = await Promise.all([
    getPublicGroupProfileData(),
    getCurrentStaffSession(),
  ]);

  const staffAction: StaffActionTarget = session
    ? {
        href: getDefaultRouteForUser(session.role, session.customPermissions),
        label: "Portal POS",
      }
    : {
        href: "/login",
        label: "Masuk Staf",
      };

  return { profileData, staffAction };
}
