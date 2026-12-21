import type { Metadata } from "next";
import { ContactView } from "@/components/profile/contact-view";
import { getPublicProfileShellContext } from "@/server/group-profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kontak & Lokasi Cabang — 1621F&B Group",
  description:
    "Alamat lengkap, jam operasional WIB, WhatsApp, Instagram, dan tautan reservasi resmi cabang LATTESPACE, KAITEKI RAMEN, dan SAIKO RAMEN.",
};

export default async function ContactPage() {
  const { profileData, staffAction } = await getPublicProfileShellContext();
  return (
    <ContactView branches={profileData.branches} staffAction={staffAction} />
  );
}
