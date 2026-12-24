import "server-only";

import type { StaffActionTarget } from "@/components/profile/public-profile-shell";
import type { GroupProfilePageData } from "@/lib/group-profile";
import type { TaxAndServiceConfig } from "@/lib/money";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPublicProfileShellContext } from "@/server/group-profile";

export interface DemoMenuProduct {
  id: string;
  name: string;
  categoryName: string;
  price: number;
  description: string;
  supportsTemperature: boolean;
}

export interface PublicDemoContextData {
  profileData: GroupProfilePageData;
  staffAction: StaffActionTarget;
  outletName: string;
  outletAddress: string;
  taxConfig: TaxAndServiceConfig;
  products: DemoMenuProduct[];
}

const FALLBACK_DEMO_PRODUCTS: DemoMenuProduct[] = [
  {
    id: "demo-1",
    name: "Kopi Susu Gula Aren",
    categoryName: "Signature Coffee",
    price: 25000,
    description: "Espresso house blend dengan susu segar dan gula aren pilihan.",
    supportsTemperature: true,
  },
  {
    id: "demo-2",
    name: "Matcha Latte Premium",
    categoryName: "Non-Coffee",
    price: 28000,
    description: "Bubuk matcha Uji autentik dengan susu creamy.",
    supportsTemperature: true,
  },
  {
    id: "demo-3",
    name: "Americano Classic",
    categoryName: "Classic Coffee",
    price: 20000,
    description: "Double shot espresso 100% arabica dengan air mineral.",
    supportsTemperature: true,
  },
  {
    id: "demo-4",
    name: "Ramen Shoyu Ayam Spesial",
    categoryName: "Makanan Utama",
    price: 42000,
    description: "Mie ramen kenyal, kuah shoyu gurih, ayam panggang, dan telur ajitama.",
    supportsTemperature: false,
  },
  {
    id: "demo-5",
    name: "Nasi Chicken Katsu Curry",
    categoryName: "Makanan Utama",
    price: 39000,
    description: "Chicken katsu renyah dengan saus kari Jepang dan nasi hangat.",
    supportsTemperature: false,
  },
  {
    id: "demo-6",
    name: "Singkong Keju Goreng",
    categoryName: "Camilan",
    price: 16000,
    description: "Singkong goreng renyah dengan taburan keju parut.",
    supportsTemperature: false,
  },
];

function inferTemperatureSupport(name: string, categoryName: string): boolean {
  const combined = `${name} ${categoryName}`.toLowerCase();
  if (combined.includes("montblanc")) return false;
  return (
    combined.includes("minuman") ||
    combined.includes("coffee") ||
    combined.includes("kopi") ||
    combined.includes("latte") ||
    combined.includes("matcha") ||
    combined.includes("coklat") ||
    combined.includes("chocolate") ||
    combined.includes("tea") ||
    combined.includes("teh") ||
    combined.includes("signature") ||
    combined.includes("klasik") ||
    combined.includes("classic")
  );
}

/**
 * Memuat konteks menu & profil outlet secara read-only untuk halaman sandbox /demo.
 * Tidak melakukan penulisan apa pun ke database agar data transaksi & stok live tetap aman.
 */
export async function getPublicDemoContext(): Promise<PublicDemoContextData> {
  const { profileData, staffAction } = await getPublicProfileShellContext();
  const primaryBranch = profileData.branches[0] ?? null;

  let products: DemoMenuProduct[] = FALLBACK_DEMO_PRODUCTS;
  let outletName = primaryBranch?.name ?? "1621F&B Group";
  let outletAddress =
    primaryBranch?.address ?? "Kedai & Restoran 1621F&B Group";
  let taxConfig: TaxAndServiceConfig = {
    taxEnabled: false,
    taxPercent: null,
    serviceEnabled: false,
    servicePercent: null,
    priceIncludesTax: false,
  };

  try {
    const admin = createSupabaseAdminClient();
    const { data: outletRow } = await admin
      .from("outlets")
      .select(
        "id, name, address, tax_enabled, tax_percent, service_enabled, service_percent, price_includes_tax"
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (outletRow?.id) {
      outletName = String(outletRow.name ?? outletName);
      outletAddress = String(outletRow.address ?? outletAddress);
      taxConfig = {
        taxEnabled: Boolean(outletRow.tax_enabled),
        taxPercent:
          outletRow.tax_percent !== null && outletRow.tax_percent !== undefined
            ? Number(outletRow.tax_percent)
            : null,
        serviceEnabled: Boolean(outletRow.service_enabled),
        servicePercent:
          outletRow.service_percent !== null &&
          outletRow.service_percent !== undefined
            ? Number(outletRow.service_percent)
            : null,
        priceIncludesTax: Boolean(outletRow.price_includes_tax),
      };

      const [{ data: catRows }, { data: prodRows }] = await Promise.all([
        admin
          .from("categories")
          .select("id, name, sort_order")
          .eq("outlet_id", outletRow.id)
          .is("deleted_at", null)
          .order("sort_order", { ascending: true }),
        admin
          .from("products")
          .select("id, category_id, name, description, price, is_available, is_active")
          .eq("outlet_id", outletRow.id)
          .eq("is_active", true)
          .eq("is_available", true)
          .is("deleted_at", null)
          .order("name", { ascending: true })
          .limit(24),
      ]);

      const catMap = new Map<string, string>();
      for (const c of catRows ?? []) {
        catMap.set(String(c.id), String(c.name ?? "Menu"));
      }

      const mapped: DemoMenuProduct[] = (prodRows ?? [])
        .map((p) => {
          const catName =
            catMap.get(String(p.category_id ?? "")) ?? "Menu Kedai";
          const name = String(p.name ?? "Menu");
          return {
            id: String(p.id),
            name,
            categoryName: catName,
            price: Math.max(0, Math.round(Number(p.price ?? 0))),
            description: String(p.description ?? "").trim() || `Menu ${catName} pilihan 1621F&B.`,
            supportsTemperature: inferTemperatureSupport(name, catName),
          };
        })
        .filter((item) => item.price > 0);

      if (mapped.length > 0) {
        products = mapped;
      }
    }
  } catch {
    // Gunakan fallback katalog demo bila koneksi server/env tidak tersedia saat build/preview
  }

  return {
    profileData,
    staffAction,
    outletName,
    outletAddress,
    taxConfig,
    products,
  };
}
