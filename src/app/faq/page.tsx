import type { Metadata } from "next";
import { FaqView } from "@/components/profile/faq-view";
import { getPublicProfileShellContext } from "@/server/group-profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "FAQ — 1621F&B Group",
  description:
    "Pertanyaan umum seputar pemesanan QR meja, pembayaran QRIS dan tunai di kasir, batas waktu order 15 menit, serta status pesanan di 1621F&B Group.",
};

export default async function FaqPage() {
  const { profileData, staffAction } = await getPublicProfileShellContext();
  return <FaqView branches={profileData.branches} staffAction={staffAction} />;
}
