import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildGoogleMapsSearchUrl,
  buildGroupProfileBranches,
  buildWhatsAppUrlFromPhone,
  mapPublicOutletRowToBranchView,
  normalizeBranchKey,
} from "../group-profile.ts";

describe("src/lib/group-profile.ts", () => {
  it("mengenali kunci cabang utama dari variasi penamaan database", () => {
    assert.equal(normalizeBranchKey("LATTESPACE"), "lattespace");
    assert.equal(normalizeBranchKey("Latte Space"), "lattespace");
    assert.equal(normalizeBranchKey("KAITEKI RAMEN"), "kaiteki");
    assert.equal(normalizeBranchKey("SAIKO RAMEN"), "saiko");
    assert.equal(normalizeBranchKey("Seiko Ramen"), "saiko");
    assert.equal(normalizeBranchKey("Cabang Baru"), "other");
  });

  it("memetakan baris outlet POS ke tampilan publik secara aman dan memprioritaskan data DB", () => {
    const view = mapPublicOutletRowToBranchView({
      id: "out-saiko",
      name: "SAIKO RAMEN",
      address: "Sidorejo, Metuk, Kec. Mojosongo, Kabupaten Boyolali, Jawa Tengah 57322",
      phone: "08111222333",
      description: "Ramen kaldu signature dan gyoza artisan",
      logo_url: "/logo-saiko.png",
      theme_color: "#DC2626",
      is_active: true,
      order_expiry_minutes: 15,
      tax_enabled: true,
      service_enabled: true,
      qris_enabled: true,
      operating_hours: "10.00 - 22.00 WIB",
      landing_tagline: "Rasa berani, hangat setiap mangkuk",
      landing_banners: [
        { id: "b1", imageUrl: "/menu/saiko-ramen/ultimate-saikoro-ramen.jpg" },
      ],
      reservation_url: "https://wa.me/628111222333",
      partnership_url: "javascript:alert(1)",
      feedback_url: "mailto:halo@1621group.id",
      deleted_at: null,
    });

    assert.equal(view.name, "SAIKO RAMEN");
    assert.equal(view.description, "Ramen kaldu signature dan gyoza artisan");
    assert.equal(
      view.address,
      "Sidorejo, Metuk, Kec. Mojosongo, Kabupaten Boyolali, Jawa Tengah 57322"
    );
    assert.equal(view.phone, "08111222333");
    assert.equal(view.whatsappUrl, "https://wa.me/628111222333");
    assert.equal(view.instagramHandle, "@saikoramenbyl");
    assert.equal(
      view.instagramUrl,
      "https://www.instagram.com/saikoramenbyl/"
    );
    assert.equal(view.operatingHours, "10.00 - 22.00 WIB");
    assert.equal(view.tagline, "Rasa berani, hangat setiap mangkuk");
    assert.equal(
      view.coverImageUrl,
      "/menu/saiko-ramen/ultimate-saikoro-ramen.jpg"
    );
    assert.equal(view.reservationUrl, "https://wa.me/628111222333");
    assert.equal(view.partnershipUrl, null);
    assert.equal(view.feedbackUrl, "mailto:halo@1621group.id");
    assert.equal(view.isSyncedFromDb, true);
  });

  it("mengganti alamat placeholder seed.sql pada LATTESPACE dengan alamat Boyolali dan memformat WhatsApp/Maps aman", () => {
    const latte = mapPublicOutletRowToBranchView({
      id: "latte-seed",
      name: "LATTESPACE",
      address: "Jl. Merdeka No. 1621, Jakarta",
      phone: null,
      description: "Kafe & Resto Modern",
      is_active: true,
      deleted_at: null,
    });

    assert.match(latte.address ?? "", /Metuk.*Mojosongo.*Boyolali/i);
    assert.equal(latte.phone, "0882-0030-49722");
    assert.equal(latte.whatsappUrl, "https://wa.me/62882003049722");
    assert.equal(latte.instagramHandle, "@lattespaceboyolali");
    assert.equal(latte.linktreeUrl, "https://linktr.ee/lattespaceboyolali");
    assert.equal(latte.reservationUrl, "https://linktr.ee/lattespaceboyolali");
    assert.ok(latte.mapsUrl?.startsWith("https://www.google.com/maps/search/"));

    assert.equal(buildWhatsAppUrlFromPhone("0821-3670-1163"), "https://wa.me/6282136701163");
    assert.equal(buildWhatsAppUrlFromPhone("invalid"), null);
    assert.equal(
      buildGoogleMapsSearchUrl(
        "KAITEKI RAMEN",
        "Jaringan Cabang 1621F&B Group — Area Boyolali / Solo Raya (alamat lengkap mengikuti Setting Outlet POS)"
      ),
      null
    );
  });

  it("mengurutkan 3 cabang utama sesuai urutan resmi dan mengabaikan outlet nonaktif/dihapus", () => {
    const result = buildGroupProfileBranches([
      {
        id: "3",
        name: "SAIKO RAMEN",
        description: "Deskripsi Saiko dari POS",
        is_active: true,
        deleted_at: null,
      },
      {
        id: "2",
        name: "KAITEKI RAMEN",
        description: "Deskripsi Kaiteki dari POS",
        is_active: true,
        deleted_at: null,
      },
      {
        id: "1",
        name: "LATTESPACE",
        description: "Deskripsi Latte Space dari POS",
        is_active: true,
        deleted_at: null,
      },
      {
        id: "99",
        name: "CABANG ARSIP",
        is_active: true,
        deleted_at: "2026-01-01T00:00:00Z",
      },
    ]);

    assert.equal(result.source, "database");
    assert.equal(result.branches.length, 3);
    assert.deepEqual(
      result.branches.map((b) => b.name),
      ["LATTESPACE", "KAITEKI RAMEN", "SAIKO RAMEN"]
    );
    assert.equal(result.branches[0]?.description, "Deskripsi Latte Space dari POS");
    assert.equal(result.branches[1]?.description, "Deskripsi Kaiteki dari POS");
    assert.equal(result.branches[2]?.description, "Deskripsi Saiko dari POS");
  });

  it("menyediakan fallback 3 cabang utama jika database belum tersedia atau hanya memiliki sebagian cabang", () => {
    const emptyResult = buildGroupProfileBranches([]);
    assert.equal(emptyResult.source, "fallback");
    assert.equal(emptyResult.branches.length, 3);
    assert.deepEqual(
      emptyResult.branches.map((b) => b.name),
      ["LATTESPACE", "KAITEKI RAMEN", "SAIKO RAMEN"]
    );

    const partialResult = buildGroupProfileBranches([
      {
        id: "seed-1",
        name: "LATTESPACE",
        description: "Kopi spesialti 1621",
        is_active: true,
        deleted_at: null,
      },
      {
        id: "seed-2",
        name: "SAIKO RAMEN",
        description: "kedai ramen",
        is_active: true,
        deleted_at: null,
      },
    ]);
    assert.equal(partialResult.source, "database");
    assert.equal(partialResult.branches.length, 3);
    assert.equal(partialResult.branches[0]?.isSyncedFromDb, true);
    assert.equal(partialResult.branches[1]?.name, "KAITEKI RAMEN");
    assert.equal(partialResult.branches[1]?.isSyncedFromDb, false);
    assert.equal(partialResult.branches[2]?.name, "SAIKO RAMEN");
    assert.equal(partialResult.branches[2]?.isSyncedFromDb, true);
  });
});
